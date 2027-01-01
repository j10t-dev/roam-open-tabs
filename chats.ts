// A session's chat on the server (`Chat`). What was last open and what is still to close stay in memory, for as long as
// Roam runs: losing them costs the agent one more question.

import {
	allow,
	arr,
	constant,
	deny,
	type FacetHost,
	method,
	nullable,
	type PiRoamPrincipal,
	SessionId,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { Chat, PageTab, TabId } from "./contract.ts";
import { openTabsPlugin } from "./plugin.ts";

type Remembered = { readonly last: PageTab[] | null; readonly closing: string[] };
const NOTHING: Remembered = { last: null, closing: [] };

/** What is remembered of a chat, one object for its agent and its pages. */
const ChatMemory = openTabsPlugin.local("chat-memory", {
	version: 1,
	params: { session: SessionId },
	members: {
		last: nullable(arr(PageTab)),
		closing: arr(TabId),
		tell: method(arr(PageTab)),
		closeLater: method(arr(TabId)),
		closedNow: method(),
	},
});

/** Serves `Chat` on `host`. */
export function serveChats(host: FacetHost<PiRoamPrincipal>): void {
	// Outside the objects: they end when nobody holds them, and the chat is remembered for just that time.
	const chats = new Map<SessionId, Remembered>();
	host.serve(ChatMemory, ({ session }, self) => {
		const remembered = self.writable(chats.get(session) ?? NOTHING);
		const change = (to: Partial<Remembered>): null => {
			const next = { ...remembered.value, ...to };
			chats.set(session, next);
			remembered.set(next);
			return null;
		};
		return {
			last: self.derive([remembered], ([{ last }]) => last),
			closing: self.derive([remembered], ([{ closing }]) => closing),
			tell: async (last) => change({ last }),
			closeLater: async (tabs) => change({ closing: [...new Set([...remembered.value.closing, ...tabs])] }),
			closedNow: async () => change({ closing: [] }),
		};
	});
	host.serve(
		Chat,
		({ session }, _principal, _admitted, self) => {
			const memory = self.get(ChatMemory, { session });
			return {
				// Every page that shows a chat holds its `SessionPresence`.
				pages: () =>
					self.derive(
						[host.references(SessionPresence)],
						([open]) => open.filter(({ params }) => params.session === session).length,
					),
				last: () => memory.last,
				closing: () => memory.closing,
				tell: (tabs, ctx) => memory.tell(tabs, ctx),
				closeLater: (tabs, ctx) => memory.closeLater(tabs, ctx),
				closedNow: (ctx) => memory.closedNow(ctx),
			};
		},
		{
			admit: ({ session }, principal, self) => {
				if (principal.kind === "worker" && principal.session === session)
					return constant(allow({ granted: ["agent"] }));
				if (principal.kind !== "person") return constant(deny("open-tabs: another session's chat"));
				const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
				return self.derive([answer], ([given]) =>
					given?.ticks.includes("send") === true
						? allow({ granted: ["page"] })
						: deny("open-tabs: no message from you goes to this chat"),
				);
			},
		},
	);
}
