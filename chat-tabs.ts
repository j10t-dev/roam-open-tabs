// The tabs beside each chat on the page. Roam tells them only inside the chat, which is gone while a person has another
// tab drawn over it: then they are read from the row of tabs itself, and closed by their own ×.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";

/** The tabs beside a chat, never the chat itself. */
export type ChatTabs = {
	readonly tabs: readonly ChatTab[];
	readonly close: (panes: readonly PaneId[]) => void;
};
export type ChatTab = { readonly pane: PaneId; readonly title: string; readonly unseen: boolean };

const told = new Map<SessionId, ChatTabs>();

/** Keeps what Roam tells of `session`'s tabs, until the answer is called. */
export function tellChatTabs(session: SessionId, tabs: ChatTabs): () => void {
	told.set(session, tabs);
	return () => {
		if (told.get(session) === tabs) told.delete(session);
	};
}

/** What is open beside `session`'s chat, drawn in `frame`. */
export function chatTabs(session: SessionId, frame: Element): ChatTabs {
	return told.get(session) ?? tabsInRow(frame);
}

function tabsInRow(frame: Element): ChatTabs {
	const row = [...frame.querySelectorAll("[data-pane-tab]")].flatMap((tab) => {
		const close = tab.querySelector<HTMLElement>("[data-pane-close]");
		const pane = tab.getAttribute("data-pane-tab");
		if (close === null || pane === null) return [];
		const title = tab.querySelector("[data-pane-title]")?.textContent ?? "";
		// Cast: Roam's own mark of the tab's pane.
		return [{ pane: pane as PaneId, title, unseen: tab.querySelector("[data-pane-unseen]") !== null, close }];
	});
	return {
		tabs: row,
		close: (panes) => {
			for (const { pane, close } of row) if (panes.includes(pane)) close.click();
		},
	};
}
