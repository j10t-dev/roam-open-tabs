// What the three sides share: the agents' switchable tools, and how a session's agent and the pages showing its chat
// speak. The agent's side asks; each page says what it has open, and closes what it was asked to unless the tab stays.

import {
	arr,
	bool,
	int,
	method,
	obj,
	oneOf,
	opt,
	Server,
	Session,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { openTabsPlugin } from "./plugin.ts";

export const OPEN_TABS_SWITCHES = ["list", "close"] as const;

const switches = toolSwitches(OPEN_TABS_SWITCHES, "Open tabs");

/** The agents' tools, switched off everywhere until a place switches them on. */
export const OpenTabsToolsKind = openTabsPlugin.thing("tools", {
	...switches,
	seed: { ...switches.seed, input: { disabled: [...OPEN_TABS_SWITCHES] } },
});

/** A tab as agents name it: the id of the thing it shows, or the name of Roam's own view (a terminal, the browser). */
export const TabId = str({ min: 1 });

/** Why a page keeps a tab open that an agent asks it to close. */
export const Stays = oneOf("opened-by-person", "being-written-in");
export type Stays = Static<typeof Stays>;

/** A tab one page has open beside the chat. Asked to close it, the page does so exactly when `stays` is absent. */
export const PageTab = obj({ id: TabId, name: str(), inFront: bool(), stays: opt(Stays) });
export type PageTab = Static<typeof PageTab>;

/** An agent's question to every page: what is open, and close these. */
export const Ask = obj({ ask: int(), close: arr(TabId) });
export type Ask = Static<typeof Ask>;

/** What one page had open when it was asked, before it closed anything. */
export const PageAnswer = obj({ ask: int(), tabs: arr(PageTab) });

/** Held by each page that shows the session's chat, on the session's worker, and let go as soon as it shows another. */
export const ChatPage = openTabsPlugin.remote(
	"chat-page",
	{
		version: 1,
		params: { session: SessionId },
		hostAddress: ({ session }) => Session({ session }),
		admission: obj({}),
		state: { asks: arr(Ask) },
		methods: { answer: method(PageAnswer) },
		// The agent thing's own tick: a page whose person may write in the chat.
		ticks: { send: { gives: ["asks", "answer"] } },
	},
	{ linger: false },
);

/** How many pages have the session's chat open, as Roam's own server knows it, with this plugin's half or without. */
export const OpenChats = openTabsPlugin.remote("open-chats", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { pages: int({ min: 0 }) },
});
