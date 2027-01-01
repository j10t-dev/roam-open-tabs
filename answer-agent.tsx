// A chat's page, answering the session's agent: what is open beside the chat, and closing what it may.

import { bool, map, nullable, type SessionId } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useAction, useHeld, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type SessionTabs, useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ComposerButtonProps, SideCommandsProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { isBeingWrittenIn, type TypedFields, useTypedFields } from "./being-written-in.ts";
import { type ChatTab, type ChatTabs, chatTabs, tellChatTabs } from "./chat-tabs.ts";
import { Chat, ChatPage, type PageTab } from "./contract.ts";
import { type OpenedByPerson, openedByPerson } from "./opened-by-person.ts";
import { openTabsPlugin } from "./plugin.ts";

/** Who opened each tab, per chat; `null` for a chat this device hasn't shown since the plugin came. */
const Opened = plugin(openTabsPlugin.name).pageSlot<OpenedByPerson | null>("opened", {
	initial: null,
	stored: { version: 1, schema: nullable(map(bool())) },
});

const ASKS = ["asks"] as const;
const CLOSING = ["closing"] as const;

/** Draws nothing: answers the agent while its chat's screen is on the page, whatever tab is in front. */
export function AnswerAgent({ session }: SideCommandsProps<undefined>) {
	const host = useHost();
	const typed = useTypedFields();
	const hold = useHeld(ChatPage, { session }, ASKS);
	const asks = hold.kind === "ready" ? hold.held.data.asks : undefined;
	const answer = hold.kind === "ready" ? hold.held.can.send?.answer : undefined;
	const { overlap } = useAction();
	const answered = useRef<ReadonlySet<number>>(new Set());

	// An effect, so that it sees what the agent opened just before it asked.
	useEffect(() => {
		const frame = document.querySelector(`[data-coding-session="${session}"]`);
		if (asks === undefined || answer === undefined || frame === null) return;
		for (const { ask, close } of asks) {
			if (answered.current.has(ask)) continue;
			const chat = chatTabs(session, frame);
			const opened = openedByPerson(slotOf(host, Opened, session).read(), chat.tabs);
			const tabs = chat.tabs.map((tab) => pageTab(tab, { frame, opened, typed: typed.current }));
			closeAsked(chat, tabs, close);
			void overlap((context) => answer({ ask, tabs }, context));
		}
		answered.current = new Set(asks.map(({ ask }) => ask));
	}, [session, host, asks, answer, typed, overlap]);
	return null;
}

/** Draws nothing: follows the tabs Roam tells inside the chat, for `AnswerAgent` and for the time nobody is there. */
export function FollowTabs({ where: { session, conversation } }: ComposerButtonProps) {
	const tabs = useSessionTabs();
	if (tabs === undefined || session === undefined || conversation === undefined) return null;
	return <MainChatOnly conversation={conversation} session={session} tabs={tabs} />;
}

/** A subagent's tab has a message box of its own: each would do the same. */
function MainChatOnly({ session, conversation, tabs }: FollowProps & { readonly conversation: string }) {
	const main = useMainConversation(session);
	return main.kind === "ready" && main.main === conversation ? <Following session={session} tabs={tabs} /> : null;
}

type FollowProps = { readonly session: SessionId; readonly tabs: SessionTabs };

function Following({ session, tabs: { views, close } }: FollowProps) {
	const chat = useMemo<ChatTabs>(() => ({ tabs: views.filter(({ closable }) => closable), close }), [views, close]);
	useLayoutEffect(() => tellChatTabs(session, chat), [session, chat]);
	const opened = useOpenedByPerson(session, chat.tabs);
	const hold = useHeld(Chat, { session }, CLOSING);
	const page = hold.kind === "ready" ? hold.held.can.page : undefined;
	const closing = hold.kind === "ready" ? hold.held.data.closing : undefined;
	const { overlap } = useAction();

	// What the agent wanted closed while nobody was there. Nothing is being written yet: the chat has only just come.
	useEffect(() => {
		if (page === undefined || closing === undefined || closing.length === 0) return;
		closeAsked(
			chat,
			chat.tabs.map((tab) => pageTab(tab, { opened })),
			closing,
		);
		void overlap((context) => page.closedNow(context));
	}, [page, closing, chat, opened, overlap]);

	// What is open, for an agent that asks when nobody is there.
	useEffect(() => {
		void overlap(async (context) =>
			page?.tell(
				chat.tabs.map((tab) => pageTab(tab, { opened })),
				context,
			),
		);
	}, [page, chat, opened, overlap]);
	return null;
}

function useOpenedByPerson(session: SessionId, tabs: readonly ChatTab[]): OpenedByPerson {
	const [known, setKnown] = usePageSlot(Opened, session);
	const opened = useMemo(() => openedByPerson(known, tabs), [known, tabs]);
	useEffect(() => {
		// What was stored is there already: Roam draws no chat before it has read its own stored tabs.
		if (!isSame(known, opened)) setKnown(opened);
	}, [known, opened, setKnown]);
	return opened;
}

function isSame(known: OpenedByPerson | null, opened: OpenedByPerson): boolean {
	const panes = Object.keys(opened);
	return (
		known !== null &&
		panes.length === Object.keys(known).length &&
		panes.every((pane) => known[pane] === opened[pane])
	);
}

/** What a page knows of its tabs besides their names; `frame`, where they are drawn, and `typed` once it is drawn. */
type Known = { readonly opened: OpenedByPerson; readonly frame?: Element; readonly typed?: TypedFields };

function pageTab({ pane, title }: ChatTab, { opened, frame, typed }: Known): PageTab {
	// What the tab shows, while the page draws it: Roam marks each view with its pane.
	const view = [...(frame?.querySelectorAll("[data-coding-view]") ?? [])].find(
		(each) => each.getAttribute("data-coding-view") === pane,
	);
	const tab = { id: idOf(pane), name: title, inFront: view?.checkVisibility() ?? false };
	if (opened[pane]) return { ...tab, stays: "opened-by-person" };
	if (view !== undefined && typed !== undefined && isBeingWrittenIn(view, typed)) {
		return { ...tab, stays: "being-written-in" };
	}
	return tab;
}

/** Closes those of `tabs` that `asked` names and that don't stay. */
function closeAsked(chat: ChatTabs, tabs: readonly PageTab[], asked: readonly string[]): void {
	const ids = new Set(tabs.filter(({ id, stays }) => asked.includes(id) && stays === undefined).map(({ id }) => id));
	if (ids.size > 0) chat.close(chat.tabs.filter(({ pane }) => ids.has(idOf(pane))).map(({ pane }) => pane));
}

/** A thing's tab goes by the thing's id, as agents open it; Roam names its pane `thing:<id>`. */
function idOf(pane: string): string {
	return pane.replace(/^thing:/, "");
}
