// Your move can be a tab twice: as its list beside each chat, which its button opens, and as the page of the thing it is,
// which opening it by its id shows. Both are the same list, so here it only ever is the first.

import type { Ctx, KindName, PiRoamPrincipal, SessionId, ThingId } from "@earendil-works/pi-roam/v1";
import type { Arrangement, Change } from "./arrangement.ts";
import { thingOf } from "./things.ts";

export const YOUR_MOVE = { kind: "j10t.your-move.list" as KindName, tab: "side:j10t.your-move.list-pane" };

/** Whether each thing met so far is a Your move: what kind a thing is never changes. */
const known = new Map<string, boolean>();

/** `change` with the list beside the chat in place of every page of Your move, in it and among `tabs`. */
export async function withOneYourMove(
	change: Change,
	{ tabs }: Arrangement,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Change> {
	const { open = [], close = [] } = change;
	const ids = [...new Set([...open, ...tabs].map(({ id }) => id))].filter((id) => !id.startsWith("side:"));
	const are = await Promise.all(ids.map((id) => isYourMove(id, session, ctx)));
	const pages = ids.filter((_, at) => are[at] === true);
	return pages.length === 0 ? change : asList(change, pages, tabs, close);
}

function asList(change: Change, pages: readonly string[], tabs: Arrangement["tabs"], close: readonly string[]): Change {
	const list = (id: string): string => (pages.includes(id) ? YOUR_MOVE.tab : id);
	// One that stands there already makes way for the list too, unless this change closes it.
	const standing = tabs.filter(({ id }) => pages.includes(id) && !close.includes(id));
	const isListOpen = tabs.some(({ id }) => id === YOUR_MOVE.tab);
	const open = [...(isListOpen ? [] : standing), ...(change.open ?? [])].map((tab) => ({ ...tab, id: list(tab.id) }));
	return {
		...change,
		...(open.length === 0 ? {} : { open }),
		close: [...close, ...pages],
		...(typeof change.front === "string" ? { front: list(change.front) } : {}),
	};
}

async function isYourMove(id: string, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const before = known.get(id);
	if (before !== undefined) return before;
	const thing = await thingOf(id as ThingId, session, ctx);
	if (thing !== undefined) known.set(id, thing.kind === YOUR_MOVE.kind);
	return thing?.kind === YOUR_MOVE.kind;
}
