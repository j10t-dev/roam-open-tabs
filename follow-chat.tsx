// A page that has a chat open, following the chat's arrangement: what it shows, what people change there.

import { int, nullable, reportError, type SessionId } from "@earendil-works/pi-roam/v1";
import {
	plugin,
	slotOf,
	useAction,
	useHeld,
	useHost,
	useNarrowViewport,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type SessionTabs, useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	type ComposerButtonProps,
	type SessionPart,
	SessionParts,
	type SessionSide,
	type SideCommandsProps,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { isBeingWrittenIn, type TypedFields, useTypedFields } from "./being-written-in.ts";
import { type ChatTabs, chatTabs, tellChatTabs, useChatTabs } from "./chat-tabs.ts";
import { ChatPage } from "./contract.ts";
import { Follower, type Here, type Page } from "./follower.ts";
import { openTabsPlugin } from "./plugin.ts";
import { openerOf, partOf } from "./tab-opener.ts";

const READ = ["arrangement", "isTold"] as const;

/** The last revision this device showed of each chat. */
const Seen = plugin(openTabsPlugin.name).pageSlot<number | null>("seen", {
	initial: null,
	stored: { version: 1, schema: nullable(int()) },
});

/** Draws nothing: follows the arrangement while the chat's screen is on the page, whatever tab is in front. */
export function FollowArrangement({ session }: SideCommandsProps<undefined>) {
	const side = useSessionSide();
	const parts = useRegistry(SessionParts);
	return side === undefined || parts === undefined ? null : (
		<Following key={session} parts={parts} session={session} side={side} />
	);
}

type FollowingProps = {
	readonly session: SessionId;
	readonly side: SessionSide;
	readonly parts: readonly SessionPart[];
};

function Following({ session, side, parts }: FollowingProps) {
	const [page] = useState(() => crypto.randomUUID());
	const hold = useHeld(ChatPage, { session, page }, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const arrangement = held?.data.arrangement;
	const isTold = held?.data.isTold === true;
	const told = useChatTabs(session);
	const phone = useNarrowViewport();
	const typed = useTypedFields();
	// On the page's own reference: it is kept until a change is through, also when the person leaves the chat.
	const { overlap } = useAction(held);
	const host = useHost();
	const read = useRef<string>(undefined);
	const [step, again] = useReducer((count: number) => count + 1, 0);

	const now = { server: held?.plain, side, parts, overlap };
	const latest = useRef(now);
	useLayoutEffect(() => {
		latest.current = now;
	});
	// Parts some plugin had on this page. One of them that is missing is away; one never met is Roam's own business.
	const met = useRef(new Set<string>());
	useLayoutEffect(() => {
		for (const name of namesOf(parts)) met.current.add(name);
	}, [parts]);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	const [follower] = useState(() => {
		return new Follower({
			canOpen: (id) => openerOf(id, latest.current.parts) !== undefined,
			canDraw: (id) => {
				const part = partOf(id);
				return part === undefined || !met.current.has(part) || namesOf(latest.current.parts).includes(part);
			},
			open: (id, options) => openerOf(id, latest.current.parts)?.(latest.current.side, options),
			close: (ids) => chatTabs(session)?.close(ids.map(paneOf)),
			reveal: (id) => {
				const show = chatTabs(session)?.show;
				show?.(paneOf(id));
				return show !== undefined;
			},
			change: async (change) => {
				const sent = await latest.current.overlap(async (context) =>
					latest.current.server?.change(change, context),
				);
				if (sent.kind === "done" && sent.value !== undefined) return sent.value;
				throw new Error("open-tabs: the change didn't arrive");
			},
			show: async (view) => {
				const sent = await latest.current.overlap(async (context) => latest.current.server?.show(view, context));
				if (sent.kind !== "done") throw new Error("open-tabs: what the page shows didn't arrive");
			},
			seen: () => slotOf(host, Seen, session).read() ?? undefined,
			saw: (revision) => void slotOf(host, Seen, session).set(revision),
			again: (ms) => {
				clearTimeout(timer.current);
				timer.current = setTimeout(again, ms);
			},
		} satisfies Page);
	});

	useEffect(() => {
		const note = ({ target }: Event): void => {
			const view = target instanceof Element ? target.closest("[data-coding-view]") : null;
			if (view === null || frameOf(session)?.contains(view) !== true) return;
			const id = idOf(view.getAttribute("data-coding-view") ?? "");
			if (read.current === id) return;
			read.current = id;
			again();
		};
		document.addEventListener("wheel", note, { capture: true, passive: true });
		return () => document.removeEventListener("wheel", note, { capture: true });
	}, [session]);

	// After each commit that changed something: what is on the page is what the person sees.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `step` asks for another look.
	useEffect(() => {
		// The newest, which this render may not have yet.
		const tabs = chatTabs(session);
		if (arrangement === undefined || tabs === undefined) return;
		try {
			follower.step(arrangement, { ...hereOf(session, tabs, phone, typed.current), read: read.current }, isTold);
			read.current = undefined;
		} catch (error) {
			// Thrown here it would take the whole chat off the page.
			reportError("open-tabs: this page can't follow the chat's tabs", error);
		}
	}, [session, arrangement, isTold, told, phone, typed, follower, step]);
	return null;
}

function namesOf(parts: readonly SessionPart[]): readonly string[] {
	return parts.map(({ part }) => part);
}

function hereOf(session: SessionId, tabs: ChatTabs, phone: boolean, typed: TypedFields): Here {
	// Roam marks each view with its pane.
	const views = new Map(
		[...(frameOf(session)?.querySelectorAll("[data-coding-view]") ?? [])].map((view) => [
			idOf(view.getAttribute("data-coding-view") ?? ""),
			view,
		]),
	);
	const isVisible = (id: string): boolean => views.get(id)?.checkVisibility() === true;
	const preview = tabs.preview === undefined ? undefined : idOf(tabs.preview);
	return {
		tabs: tabs.tabs.map(({ pane, title, unseen }) => ({ id: idOf(pane), name: title, unseen })),
		at: tabs.at === undefined ? undefined : idOf(tabs.at),
		phone,
		touch: window.matchMedia("(pointer: coarse)").matches,
		width: window.innerWidth,
		visible: tabs.tabs.map(({ pane }) => idOf(pane)).filter(isVisible),
		preview: preview !== undefined && isVisible(preview) ? preview : undefined,
		isWrittenIn: (id) => {
			const view = views.get(id);
			return view !== undefined && isBeingWrittenIn(view, typed);
		},
	};
}

function frameOf(session: SessionId): Element | null {
	return document.querySelector(`[data-coding-session="${session}"]`);
}

/** A thing's tab goes by the thing's id, as agents open it; Roam names its pane `thing:<id>`, its own views `side:…`. */
function idOf(pane: string): string {
	return pane.replace(/^thing:/, "");
}

function paneOf(id: string): PaneId {
	// Cast: made as Roam makes it.
	return (id.startsWith("side:") ? id : `thing:${id}`) as PaneId;
}

/** Draws nothing: passes on the tabs, which Roam tells only inside the chat. */
export function TellTabs({ where: { session, conversation } }: ComposerButtonProps) {
	const tabs = useSessionTabs();
	if (tabs === undefined || session === undefined || conversation === undefined) return null;
	return <MainChatOnly conversation={conversation} session={session} tabs={tabs} />;
}

type TellProps = { readonly session: SessionId; readonly tabs: SessionTabs };

/** A subagent's tab has a message box of its own: each would tell the same. */
function MainChatOnly({ session, conversation, tabs }: TellProps & { readonly conversation: string }) {
	const main = useMainConversation(session);
	return main.kind === "ready" && main.main === conversation ? <Telling session={session} tabs={tabs} /> : null;
}

function Telling({ session, tabs: { views, close } }: TellProps) {
	useLayoutEffect(() => {
		// A preview makes way for the next one by itself: it is the chat's once the person keeps it.
		const beside = views.filter(({ closable, pending }) => closable && !pending);
		const at = beside.find(({ shown }) => shown)?.pane;
		return tellChatTabs(session, "chat", { tabs: beside, at, close });
	}, [session, views, close]);
	return null;
}
