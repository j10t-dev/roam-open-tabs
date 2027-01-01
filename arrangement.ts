// What is open beside a chat: plain data and what a change makes of it. The server keeps one per chat; pages follow it.

import { arr, int, nullable, obj, oneOf, opt, type Static, str } from "@earendil-works/pi-roam/v1";

/** A tab as agents name it: the id of the thing it shows, or the name of Roam's own view (a terminal, the browser). */
export const TabId = str({ min: 1 });

/** A tab, and who opened it. What a person opened no agent closes. */
export const Tab = obj({ id: TabId, name: str(), by: oneOf("agent", "person") });
export type Tab = Static<typeof Tab>;

/** What is open, in the order it was opened, and which of them is in front. Each change is a revision further. */
export const Arrangement = obj({
	revision: int({ min: 0 }),
	tabs: arr(Tab),
	front: nullable(TabId),
	/**
	 * What was closed, the latest last: a device that still has one of these closes it too. Any other tab a device
	 * brings is added, as nobody closed it.
	 */
	closed: arr(TabId),
});
export type Arrangement = Static<typeof Arrangement>;

/** How many closed tabs are remembered. An older one may come back once, from a device that still has it. */
const CLOSED_MAX = 500;

/** A chat no page has shown and no agent has arranged yet. */
export const UNKNOWN: Arrangement = { revision: 0, tabs: [], front: null, closed: [] };

/** A change to an arrangement. Without `front`, the last of `open` comes to the front; `null` leaves it as it was. */
export const Change = obj({ open: opt(arr(Tab)), close: opt(arr(TabId)), front: opt(nullable(TabId)) });
export type Change = Static<typeof Change>;

/** `before` after `change`; `before` itself where that changes nothing. */
export function changed(before: Arrangement, { open = [], close = [], front }: Change): Arrangement {
	const left = before.tabs.filter(({ id }) => !close.includes(id));
	const added = open.filter(
		({ id }, at) => !left.some((tab) => tab.id === id) && open.findIndex((tab) => tab.id === id) === at,
	);
	const tabs = [...left, ...added];
	const isOpen = (id: string | null | undefined): id is string => tabs.some((tab) => tab.id === id);
	const next = [front, front === null ? null : open.at(-1)?.id, before.front, tabs.at(-1)?.id].find(isOpen) ?? null;
	const closed = [...new Set([...before.closed, ...close])].filter((id) => !isOpen(id)).slice(-CLOSED_MAX);
	const same =
		added.length === 0 &&
		left.length === before.tabs.length &&
		next === before.front &&
		closed.length === before.closed.length &&
		closed.every((id, at) => id === before.closed[at]);
	return same && before.revision > 0 ? before : { revision: before.revision + 1, tabs, front: next, closed };
}
