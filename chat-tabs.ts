// The tabs beside each chat on the page. Roam tells them only inside the chat, which is gone while a person has another
// tab drawn over it: then they are read from the row of tabs itself, and closed by their own ×.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useCallback, useSyncExternalStore } from "react";

export type ChatTab = { readonly pane: PaneId; readonly title: string; readonly unseen: boolean };

/** The tabs beside a chat, never the chat itself. */
export type ChatTabs = {
	readonly tabs: readonly ChatTab[];
	/** The tab they are at. */
	readonly at: PaneId | undefined;
	readonly close: (panes: readonly PaneId[]) => void;
};

const told = new Map<SessionId, ChatTabs>();
const listeners = new Set<() => void>();

/** Keeps what Roam tells of `session`'s tabs, until the answer is called. */
export function tellChatTabs(session: SessionId, tabs: ChatTabs): () => void {
	told.set(session, tabs);
	for (const listener of listeners) listener();
	return () => {
		if (told.get(session) === tabs) told.delete(session);
		for (const listener of listeners) listener();
	};
}

/** What Roam tells of `session`'s tabs now: nothing while the chat isn't drawn. */
export function useToldTabs(session: SessionId): ChatTabs | undefined {
	return useSyncExternalStore(
		subscribe,
		useCallback(() => told.get(session), [session]),
	);
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** The tabs in the row over `frame`'s views while one of them covers the chat; nothing while none does. */
export function tabsOverChat(frame: Element): ChatTabs | undefined {
	const chat = frame.querySelector('[data-pane-tab="transcript"]');
	if (chat === null || chat.hasAttribute("data-active")) return undefined;
	const row = [...frame.querySelectorAll("[data-pane-tab]")].flatMap((tab) => {
		const close = tab.querySelector<HTMLElement>("[data-pane-close]");
		const pane = tab.getAttribute("data-pane-tab");
		if (close === null || pane === null || tab.hasAttribute("data-pane-pending")) return [];
		const title = tab.querySelector("[data-pane-title]")?.textContent ?? "";
		const unseen = tab.querySelector("[data-pane-unseen]") !== null;
		// Cast: Roam's own mark of the tab's pane.
		return [{ pane: pane as PaneId, title, unseen, close, active: tab.hasAttribute("data-active") }];
	});
	return {
		tabs: row,
		at: row.find(({ active }) => active)?.pane,
		close: (panes) => {
			for (const { pane, close } of row) if (panes.includes(pane)) close.click();
		},
	};
}
