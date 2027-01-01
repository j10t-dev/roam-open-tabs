// The pages that show a session's chat, on its worker: an agent's question goes to all of them, and their answers are
// gathered. Nothing is stored.

import {
	arr,
	type FacetHost,
	int,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { admitBySessionAccess, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { Ask, Chat, ChatPage, PageAnswer, PageTab, TabId } from "./contract.ts";
import { openTabsPlugin } from "./plugin.ts";

/** How long a page may take, asleep on a phone for one, before the agent is told that it didn't answer. */
const WAIT_MS = 3000;

/**
 * Asks every page showing the chat what it has open, and to close the tabs in `close`. With none, they close once one
 * does, and the answer has what was open when one `last` did.
 */
export const ChatPages = openTabsPlugin.local("chat-pages", {
	version: 1,
	params: {},
	members: {
		asks: arr(Ask),
		ask: method(
			obj({ close: arr(TabId) }),
			obj({ pages: arr(arr(PageTab)), silent: int(), notLoaded: int(), last: nullable(arr(PageTab)) }),
		),
		answer: method(PageAnswer),
	},
});

type Waiting = { readonly expected: number; readonly pages: PageTab[][]; readonly settle: () => void };

/** Serves `ChatPages` and what each page holds of it (`ChatPage`) on `host`. */
export function serveChatPages(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ChatPages, (_params, self) => {
		const asks = self.writable<Ask[]>([]);
		const held = host.references(ChatPage);
		const { session } = self.registry(WorkerRuntime).value;
		const waiting = new Map<number, Waiting>();
		let last = 0;
		let ended = false;
		self.open(
			async () => null,
			() => {
				ended = true;
				for (const { settle } of waiting.values()) settle();
			},
		);
		const answersOf = (close: string[], expected: number): Promise<PageTab[][]> => {
			const ask = ++last;
			const pages: PageTab[][] = [];
			return new Promise((resolve) => {
				const settle = () => {
					clearTimeout(timer);
					waiting.delete(ask);
					if (!ended) asks.set(asks.value.filter((each) => each.ask !== ask));
					resolve(pages);
				};
				const timer = setTimeout(settle, WAIT_MS);
				waiting.set(ask, { expected, pages, settle });
				asks.set([...asks.value, { ask, close }]);
			});
		};
		return {
			asks: self.derive([asks], ([now]) => now),
			ask: async ({ close }, ctx) => {
				const chat = withTicks(await ctx.get(Chat, { session }), "agent");
				const expected = held.value.length;
				const notLoaded = Math.max(0, (chat?.pages.value ?? 0) - expected);
				const pages = expected === 0 ? [] : await answersOf(close, expected);
				if (pages.length > 0) return { pages, silent: Math.max(0, expected - pages.length), notLoaded, last: null };
				// A page that is there but asleep, a locked phone's, is as good as none.
				if (close.length > 0) await chat?.closeLater(close, ctx);
				return { pages: [], silent: 0, notLoaded, last: chat?.last.value ?? null };
			},
			answer: async ({ ask, tabs }) => {
				const asked = waiting.get(ask);
				if (asked === undefined) return null;
				asked.pages.push(tabs);
				if (asked.pages.length >= asked.expected) asked.settle();
				return null;
			},
		};
	});
	host.serve(
		ChatPage,
		(_params, _principal, _admitted, self) => {
			const pages = self.get(ChatPages, {});
			return { asks: () => pages.asks, answer: (answer, ctx) => pages.answer(answer, ctx) };
		},
		{ admit: admitBySessionAccess(ChatPage) },
	);
}
