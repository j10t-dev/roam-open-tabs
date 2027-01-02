// What the three sides share: the agents' switchable tools, and a chat's arrangement on the server, as its agent and the
// pages that show it hold it.

import {
	arr,
	bool,
	int,
	method,
	nullable,
	obj,
	oneOf,
	type RequestId,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { Arrangement, Change, Tab, TabId } from "./arrangement.ts";
import { LOOKED_AT } from "./looked-at.ts";
import { openTabsPlugin } from "./plugin.ts";

/** `close` is the switch of `arrange`: it was there first, and a place keeps what it chose. */
export const OPEN_TABS_SWITCHES = ["list", "close"] as const;

const switches = toolSwitches(OPEN_TABS_SWITCHES, "Open tabs");

/** The agents' tools, switched off everywhere until a place switches them on. */
export const OpenTabsToolsKind = openTabsPlugin.thing("tools", {
	...switches,
	seed: { ...switches.seed, input: { disabled: [...OPEN_TABS_SWITCHES] } },
});

/** Why a tab an agent closes stays as it is. */
export const Stays = oneOf("opened-by-person", "being-written-in", "not-open");
export type Stays = Static<typeof Stays>;

/** What a page shows beside the chat once it followed the arrangement up to `revision`. */
export const PageView = obj({
	revision: int(),
	/** Whether the page shows one view at a time, as on a phone: then the chat stays in front. */
	phone: bool(),
	/** Whether it is worked with a finger: a phone, not a narrow window. */
	touch: bool(),
	width: int(),
	/** The tabs the person can see there now. */
	visible: arr(TabId),
	/** The tab with the cursor in it, or with something typed and not sent. */
	writingIn: nullable(TabId),
	/**
	 * The arrangement's front tab there: `open`, in front or behind; `waits` while opening it would cover what the
	 * person wrote; `elsewhere`, as it only opens where a person opened it.
	 */
	front: oneOf("open", "waits", "elsewhere"),
	/** Tabs it was to close and didn't, as the person is writing in them. */
	kept: arr(TabId),
});
export type PageView = Static<typeof PageView>;

/** A question an agent raised with people. */
export const Question = str<RequestId>();

/** Something an answer named: a tab to press, or in words why there is none. */
export const Named = obj({ id: TabId, name: str(), trouble: nullable(str()) });
export type Named = Static<typeof Named>;

/** A chat's arrangement as its own agents hold it. */
export const Chat = openTabsPlugin.remote("arrangement", {
	version: 4,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { arrangement: Arrangement },
	methods: {
		/** Makes `change` and waits for nobody. */
		change: method(Change),
		/** Keeps what `answer` named, for the row under it. */
		keepNamed: method(obj({ answer: str(), named: arr(Named) })),
		/** Keeps what `question` shows: once it is settled, those tabs go, beside whatever chat they are. */
		asked: method(obj({ question: Question, shows: arr(TabId) })),
		/** Adds to that, where the question is still open. */
		alsoShows: method(obj({ question: Question, shows: arr(TabId) })),
		/** What is open beside other chats, by name: what an answer may speak of besides its own chat's things. */
		elsewhere: method(obj({}), arr(obj({ id: TabId, name: str() }))),
		/** Makes `change` and waits for the pages that have the chat open to follow; an empty one only looks. */
		arrange: method(
			Change,
			obj({
				arrangement: Arrangement,
				pages: arr(PageView),
				silent: int(),
				notLoaded: int(),
				closed: arr(Tab),
				kept: arr(obj({ id: TabId, why: Stays })),
			}),
		),
	},
});

/** A chat's arrangement as one page that has the chat open holds it; let go as soon as the page shows another. */
export const ChatPage = openTabsPlugin.remote(
	"arrangement-page",
	{
		version: 4,
		params: { session: SessionId, page: str() },
		hostAddress: () => Server(),
		admission: obj({}),
		/** `isTold`: whether the server knows what this page shows. It forgets when Roam or the link starts anew. */
		state: { arrangement: Arrangement, isTold: bool() },
		methods: {
			/** What the person did, or Roam itself. Answers the revision it made. */
			change: method(Change, int()),
			/** What the page shows now. */
			show: method(PageView),
		},
	},
	{ linger: false },
);

/** What the answers of a chat named, for whoever may read the chat. */
export const NamedInChat = openTabsPlugin.remote("named", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	/** The latest answers that named something, by the key Roam gives an answer's row. */
	state: { answers: arr(obj({ answer: str(), named: arr(Named) })) },
});

/** What was made to be looked at in a place and everything below it, chats too, the newest first: Search goes by it. */
export const MadeAnywhere = openTabsPlugin.selection("made-anywhere", {
	kinds: LOOKED_AT.map((name) => ({ kind: "thing", name }) as const),
	depth: "everything",
	sort: [{ by: "madeAt", dir: "desc" }],
});
