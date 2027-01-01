// What is open beside a chat: plain data and what a change makes of it. The server keeps one per chat; pages follow it.

import { arr, bool, int, nullable, obj, oneOf, opt, type Static, str } from "@earendil-works/pi-roam/v1";

/** A tab as agents name it: the id of the thing it shows, or the name of Roam's own view (a terminal, the browser). */
export const TabId = str({ min: 1 });

/** A tab, and who opened it. What a person opened no agent closes. */
export const Tab = obj({
	id: TabId,
	name: str(),
	by: oneOf("agent", "person"),
	/** Whether a person has gone to it or scrolled in it: then it stays when the question it was shown for is over. */
	touched: opt(bool()),
});
export type Tab = Static<typeof Tab>;

/** What is open, in the order it was opened, and which of them is in front. Each change is a revision further. */
export const Arrangement = obj({
	revision: int({ min: 0 }),
	tabs: arr(Tab),
	front: nullable(TabId),
	/** Who put that one in front. What a person chose or has gone to, nothing that opens by itself covers while they are there. */
	frontBy: oneOf("agent", "person", "itself"),
	/**
	 * What was closed, the latest last: a device that still has one of these closes it too. Any other tab a device
	 * brings is added, as nobody closed it.
	 */
	closed: arr(TabId),
	/** Those of `closed` a person closed by hand: they don't open again by themselves. */
	dismissed: arr(TabId),
	/** Those of `closed` that went with their question: an answer that only mentions one doesn't open it again. */
	over: arr(TabId),
});
export type Arrangement = Static<typeof Arrangement>;

/** How many closed tabs are remembered. An older one may come back once, from a device that still has it. */
const CLOSED_MAX = 500;

/** A chat no page has shown and no agent has arranged yet. */
export const UNKNOWN: Arrangement = {
	revision: 0,
	tabs: [],
	front: null,
	frontBy: "agent",
	closed: [],
	dismissed: [],
	over: [],
};

/** A change to an arrangement. Without `front`, the last of `open` comes to the front; `null` leaves it as it was. */
export const Change = obj({
	open: opt(arr(Tab)),
	close: opt(arr(TabId)),
	front: opt(nullable(TabId)),
	/**
	 * Who does it: an `agent`, a `person` by hand, or nobody (`itself`), as what an answer names opens. Nothing of the
	 * last kind covers what a person chose while they are there, or brings back what they closed.
	 */
	by: oneOf("agent", "person", "itself"),
	/** Those of `open` that an answer only mentions: the agent didn't work on them. */
	mentioned: opt(arr(TabId)),
	/** Tabs a person has used without bringing them to the front: scrolled or pressed in. */
	touched: opt(arr(TabId)),
	/** Who chose `front`, where that is somebody else: closing one tab by hand doesn't choose the one behind it. */
	frontBy: opt(oneOf("agent", "person", "itself")),
});
export type Change = Static<typeof Change>;

/**
 * `before` after `change`; `before` itself where that changes nothing. Without `isWatched` nobody has the chat open:
 * what opens by itself covers nothing anybody looks at, and waits in front.
 */
export function changed(
	before: Arrangement,
	{ open: asked = [], close = [], front, mentioned = [], touched = [], by, frontBy = by }: Change,
	{ isWatched = true, endsQuestion = false }: { readonly isWatched?: boolean; readonly endsQuestion?: boolean } = {},
): Arrangement {
	const open = by === "itself" ? asked.filter(({ id }) => !staysClosed(before, id, mentioned.includes(id))) : asked;
	const left = before.tabs.filter(({ id }) => !close.includes(id));
	const added = open.filter(
		({ id }, at) => !left.some((tab) => tab.id === id) && open.findIndex((tab) => tab.id === id) === at,
	);
	const known = [...left, ...added];
	const isOpen = (id: string | null | undefined): id is string => known.some((tab) => tab.id === id);
	// What opens by itself comes with the first named first; an agent's own list ends with what it wants seen.
	const instead = by === "itself" ? open[0]?.id : open.at(-1)?.id;
	const wanted = front === null ? undefined : [front, instead].find(isOpen);
	const mayCover = by !== "itself" || !isWatched || before.frontBy !== "person" || !isOpen(before.front);
	const chosen = mayCover ? wanted : undefined;
	const next = [chosen, before.front, known.at(-1)?.id].find(isOpen) ?? null;
	const used = frontBy === "person" && chosen !== undefined ? [...touched, chosen] : touched;
	const tabs = known.map((tab) => (used.includes(tab.id) && tab.touched !== true ? { ...tab, touched: true } : tab));
	const closed = remembered([...before.closed, ...close], isOpen);
	const dismissed = remembered([...before.dismissed, ...(by === "person" ? close : [])], isOpen);
	const keptBy = next === before.front ? before.frontBy : "agent";
	const over = remembered([...before.over, ...(endsQuestion ? close : [])], isOpen);
	const after: Arrangement = {
		revision: before.revision + 1,
		tabs,
		front: next,
		frontBy: chosen === undefined ? keptBy : frontBy,
		closed,
		dismissed,
		over,
	};
	const same =
		added.length === 0 &&
		left.length === before.tabs.length &&
		tabs.every((tab, at) => tab === before.tabs[at]) &&
		next === before.front &&
		after.frontBy === before.frontBy &&
		isSame(closed, before.closed) &&
		isSame(dismissed, before.dismissed) &&
		isSame(over, before.over);
	return same && before.revision > 0 ? before : after;
}

/** Whether tab `id` doesn't open by itself: a person closed it, or it went with its question and is only mentioned. */
export function staysClosed({ dismissed, over }: Arrangement, id: string, isMentioned: boolean): boolean {
	return dismissed.includes(id) || (over.includes(id) && isMentioned);
}

/** `before` once the question that showed `shown` is over: without those that an agent opened and nobody touched. */
export function withoutShown(before: Arrangement, shown: readonly string[]): Arrangement {
	const over = before.tabs.filter(({ id, by, touched }) => shown.includes(id) && by === "agent" && touched !== true);
	return over.length === 0
		? before
		: changed(before, { close: over.map(({ id }) => id), by: "agent" }, { endsQuestion: true });
}

function remembered(ids: readonly string[], isOpen: (id: string) => boolean): string[] {
	return [...new Set(ids)].filter((id) => !isOpen(id)).slice(-CLOSED_MAX);
}

function isSame(some: readonly string[], others: readonly string[]): boolean {
	return some.length === others.length && some.every((id, at) => id === others[at]);
}
