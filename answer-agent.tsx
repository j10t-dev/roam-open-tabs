// A chat's page, answering the session's agent: what is open beside the chat, and closing what it may.

import { bool, map, nullable, type SessionId } from "@earendil-works/pi-roam/v1";
import { plugin, useAction, useHeld, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type SessionTab, type SessionTabs, useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo, useRef } from "react";
import { isBeingWrittenIn, useTypedFields } from "./being-written-in.ts";
import { ChatPage, type PageTab, type Stays } from "./contract.ts";
import { type OpenedByPerson, openedByPerson } from "./opened-by-person.ts";
import { openTabsPlugin } from "./plugin.ts";

/** Who opened each tab, per chat; `null` for a chat this device hasn't shown since the plugin came. */
const Opened = plugin(openTabsPlugin.name).pageSlot<OpenedByPerson | null>("opened", {
	initial: null,
	stored: { version: 1, schema: nullable(map(bool())) },
});

/** Draws nothing: answers the agent while its chat is on the page. */
export function AnswerAgent({ where: { session, conversation } }: ComposerButtonProps) {
	const tabs = useSessionTabs();
	if (tabs === undefined || session === undefined || conversation === undefined) return null;
	return <MainChatOnly conversation={conversation} session={session} tabs={tabs} />;
}

/** A subagent's tab has a message box of its own: the page would answer twice. */
function MainChatOnly({
	session,
	conversation,
	tabs,
}: {
	readonly session: SessionId;
	readonly conversation: string;
	readonly tabs: SessionTabs;
}) {
	const main = useMainConversation(session);
	return main.kind === "ready" && main.main === conversation ? <Answering session={session} tabs={tabs} /> : null;
}

const READ = ["asks"] as const;

function Answering({ session, tabs }: { readonly session: SessionId; readonly tabs: SessionTabs }) {
	const beside = useMemo(() => tabs.views.filter(({ closable }) => closable), [tabs.views]);
	const opened = useOpenedByPerson(session, beside);
	const typed = useTypedFields(tabs.area);
	const hold = useHeld(ChatPage, { session }, READ);
	const asks = hold.kind === "ready" ? hold.held.data.asks : undefined;
	const answer = hold.kind === "ready" ? hold.held.can.send?.answer : undefined;
	const { overlap } = useAction();
	const answered = useRef<ReadonlySet<number>>(new Set());

	// An effect, so that it sees what the agent opened just before it asked.
	useEffect(() => {
		if (asks === undefined || answer === undefined) return;
		for (const { ask, close } of asks) {
			if (answered.current.has(ask)) continue;
			const open = beside.map((tab) => ({ pane: tab.pane, told: told(tab) }));
			const closing = open.filter(({ told }) => close.includes(told.id) && told.stays === undefined);
			if (closing.length > 0) tabs.close(closing.map(({ pane }) => pane));
			void overlap((context) => answer({ ask, tabs: open.map(({ told }) => told) }, context));
		}
		answered.current = new Set(asks.map(({ ask }) => ask));

		function told(tab: SessionTab): PageTab {
			const view = viewOf(tab, tabs);
			const stays = staysOpen(tab, view);
			return {
				id: idOf(tab),
				name: tab.title,
				inFront: view?.checkVisibility() ?? false,
				...(stays === undefined ? {} : { stays }),
			};
		}

		function staysOpen({ pane }: SessionTab, view: Element | undefined): Stays | undefined {
			if (opened[pane]) return "opened-by-person";
			return view !== undefined && isBeingWrittenIn(view, typed.current) ? "being-written-in" : undefined;
		}
	}, [asks, answer, beside, opened, typed, tabs, overlap]);
	return null;
}

function useOpenedByPerson(session: SessionId, beside: readonly SessionTab[]): OpenedByPerson {
	const [known, setKnown] = usePageSlot(Opened, session);
	const opened = useMemo(() => openedByPerson(known, beside), [known, beside]);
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

/** A thing's tab goes by the thing's id, as agents open it; Roam names its pane `thing:<id>`. */
function idOf({ kind, pane }: SessionTab): string {
	return kind === "thing" ? pane.slice("thing:".length) : pane;
}

/** What `tab` shows, while the page draws it: Roam marks each view with its pane. */
function viewOf({ pane }: SessionTab, { area }: SessionTabs): Element | undefined {
	const views = area.current?.querySelectorAll("[data-coding-view]") ?? [];
	return [...views].find((view) => view.getAttribute("data-coding-view") === pane);
}
