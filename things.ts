// Things as the caller sees them from a chat: what one is called and what kind it is, and whether it is there at all.

import {
	type Ctx,
	type KindName,
	Locate,
	NOT_ASKED,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	ThingPlace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";

/** `thing`'s name and kind as the caller sees it from `session`; none where they can't reach it. */
export async function thingOf(
	thing: ThingId,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Found | undefined> {
	const home = (await ctx.get(ThingPlace, { thing }).catch(() => undefined))?.workspace.value;
	return (await seenFrom(session, thing, ctx)) ?? (home && (await seenFrom(home, thing, ctx)));
}

/** Whether there is a thing `thing` at all, also one the caller can't reach. */
export async function isThere(thing: ThingId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const place = await ctx.get(ThingPlace, { thing }).catch(() => undefined);
	return typeof place?.workspace.value === "string";
}

type Found = { readonly name: string; readonly kind: KindName };

/** `thing` as the caller sees it from `workspace`; none where they aren't let in on it. */
async function seenFrom(workspace: WorkspaceId, thing: ThingId, ctx: Ctx<PiRoamPrincipal>): Promise<Found | undefined> {
	const found = await ctx.get(Locate, { ...NOT_ASKED, workspace, thing }).catch(() => undefined);
	const at = found?.located.value;
	if (at?.kind !== "ready" || (at.placement !== "here" && at.placement !== "above") || !at.row.letIn) return undefined;
	return { name: at.row.name, kind: at.row.kind };
}
