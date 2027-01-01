// Your move can be a tab twice: as its list beside each chat, which its button opens, and as the page of the thing it is,
// which opening it by its id shows. Both are the same list, so here it only ever is the first.

import {
	type Ctx,
	type KindName,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	ThingsList,
} from "@earendil-works/pi-roam/v1";
import type { Arrangement, Change } from "./arrangement.ts";
import { thingOf } from "./things.ts";

export const YOUR_MOVE = { kind: "j10t.your-move.list" as KindName, tab: "side:j10t.your-move.list-pane" };

/** What kind each thing met so far is: that never changes. */
const kinds = new Map<string, KindName>();

/** `change` with the chat's list in place of the page of the same Your move, in it and among the tabs of `before`. */
export async function withOneYourMove(
	change: Change,
	before: Arrangement,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Change> {
	const ids = [...new Set([...(change.open ?? []), ...before.tabs].map(({ id }) => id))];
	const met = await Promise.all(ids.filter((id) => !id.startsWith("side:")).map((id) => kindOf(id, session, ctx)));
	if (!met.includes(YOUR_MOVE.kind)) return change;
	// Another place's Your move is another list: that one keeps its page.
	const own = await listBeside(session, ctx);
	return own === undefined || !ids.includes(own) ? change : asList(change, own, before);
}

function asList(change: Change, page: string, { tabs, front, frontBy }: Arrangement): Change {
	const { open = [], close = [] } = change;
	const list = (id: string): string => (id === page ? YOUR_MOVE.tab : id);
	// A page that stands there from before makes way for the list too, unless this change closes it.
	const standing = tabs.filter(({ id }) => id === page && !close.includes(id));
	const isListOpen = tabs.some(({ id }) => id === YOUR_MOVE.tab);
	const opened = [...(isListOpen ? [] : standing), ...open].map((tab) => ({ ...tab, id: list(tab.id) }));
	const changed: Change = {
		...change,
		...(opened.length === 0 ? {} : { open: opened }),
		close: [...new Set([...close, page])],
	};
	if (typeof change.front === "string") return { ...changed, front: list(change.front) };
	if (open.length > 0 && change.front === undefined) return changed;
	// Nothing was to come to the front: the list takes the page's place there, and nothing else moves.
	return front === page ? { ...changed, front: YOUR_MOVE.tab, frontBy } : { ...changed, front: null };
}

async function kindOf(id: string, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<KindName | undefined> {
	const kind = kinds.get(id) ?? (await thingOf(id as ThingId, session, ctx))?.kind;
	if (kind !== undefined) kinds.set(id, kind);
	return kind;
}

/** The Your move whose list stands beside `session`'s chat: the nearest one above it. */
async function listBeside(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<string | undefined> {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind: YOUR_MOVE.kind, from: "" });
	const listed = await list.watch(ctx);
	await listed.stop();
	return listed.value.rows.findLast(({ from }) => from !== null)?.thing;
}
