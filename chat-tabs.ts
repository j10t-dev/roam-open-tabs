// The tabs around each chat on the page, as Roam tells them: its layout on a desktop, the chat itself on a phone.

import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useSyncExternalStore } from "react";

export type ChatTab = {
	readonly pane: PaneId;
	readonly title: string;
	readonly unseen: boolean;
};

/** The tabs around a chat, never the chat itself. */
export type ChatTabs = {
	readonly tabs: readonly ChatTab[];
	/** The tab the person is at; `undefined` at the chat. */
	readonly at: PaneId | undefined;
	/** A preview in front in its panel. On a phone it covers the chat, and nothing can come over it. */
	readonly preview?: PaneId | undefined;
	readonly close: (panes: readonly PaneId[]) => void;
	/** Shows a tab in its own panel, without going to it. A phone has no panels. */
	readonly show?: (pane: PaneId) => void;
};

/** Who tells: the layout knows more, and is there on a desktop whatever tab is in front. */
type Teller = "layout" | "chat";

const told: Readonly<Record<Teller, Map<string, ChatTabs>>> = { layout: new Map(), chat: new Map() };
const listeners = new Set<() => void>();

/** Keeps what `teller` tells of `session`'s tabs, until the answer is called. */
export function tellChatTabs(session: string, teller: Teller, tabs: ChatTabs): () => void {
	told[teller].set(session, tabs);
	for (const listener of listeners) listener();
	return () => {
		if (told[teller].get(session) !== tabs) return;
		told[teller].delete(session);
		for (const listener of listeners) listener();
	};
}

/** What is known of `session`'s tabs now. */
export function chatTabs(session: string): ChatTabs | undefined {
	return told.layout.get(session) ?? told.chat.get(session);
}

/** As `chatTabs`, and again at each change. */
export function useChatTabs(session: string): ChatTabs | undefined {
	return useSyncExternalStore(subscribe, () => chatTabs(session));
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
