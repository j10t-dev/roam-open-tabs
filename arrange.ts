// An agent's change to its own chat's tabs: checks what it opens, and asks the server.

import {
	type Context,
	type Ctx,
	forbidden,
	type KindName,
	Locate,
	NOT_ASKED,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	ThingPlace,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import type { Tab } from "./arrangement.ts";
import { Chat } from "./contract.ts";
import type { Outcome } from "./words.ts";

/** How long the server may take, its wait for the pages included. Past that the agent goes on without it. */
const LIMIT_MS = 8000;

/** What an agent asks for, by the ids of things or of tabs that are open. */
export type Asked = {
	readonly open?: readonly string[] | undefined;
	readonly close?: readonly string[] | undefined;
	readonly front?: string | undefined;
};

/** Arranges the tabs beside `session`'s chat; `front` is opened where it isn't open. */
export function arrange(session: SessionId, { open = [], close, front }: Asked, context: Context): Promise<Outcome> {
	return chord(
		async (ctx) => {
			const chat = await ctx.get(Chat, { session });
			const ids = new Set(front === undefined ? open : [...open, front]);
			const tabs: Tab[] = [];
			for (const id of ids) {
				const isOpen = chat.arrangement.value.tabs.find((tab) => tab.id === id);
				tabs.push(isOpen ?? (await tabOf(id as ThingId, session, ctx)));
			}
			const outcome = await chat.arrange(
				{
					...(tabs.length === 0 ? {} : { open: tabs }),
					...(close === undefined ? {} : { close: [...close] }),
					...(front === undefined ? {} : { front }),
					by: "agent",
				},
				ctx,
			);
			const named = async (tab: Tab): Promise<Tab> => ({ ...tab, name: await nameNow(tab, session, ctx) });
			return {
				...outcome,
				arrangement: { ...outcome.arrangement, tabs: await Promise.all(outcome.arrangement.tabs.map(named)) },
				closed: await Promise.all(outcome.closed.map(named)),
			};
		},
		withAbortSignal(AbortSignal.timeout(LIMIT_MS), context),
	);
}

/** Keeps `thing`, which something has just shown, as the front tab beside `session`'s chat. */
export function keep(session: SessionId, thing: ThingId, context: Context): Promise<void> {
	return chord(
		async (ctx) => {
			await (await ctx.get(Chat, { session })).change(
				{ open: [await tabOf(thing, session, ctx)], by: "agent" },
				ctx,
			);
		},
		withAbortSignal(AbortSignal.timeout(LIMIT_MS), context),
	);
}

/** The tab of `thing` under its name; refused when the session's agents can't reach it. */
async function tabOf(thing: ThingId, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<Tab> {
	const found = await thingOf(thing, session, ctx);
	if (found === undefined) throw forbidden(`open-tabs: ${thing} is no thing you can reach, and no tab that is open`);
	return { id: thing, name: found.name, by: "agent" };
}

/** `thing`'s name and kind as `session`'s agents see it; none where they can't reach it. */
export async function thingOf(
	thing: ThingId,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Found | undefined> {
	const home = (await ctx.get(ThingPlace, { thing }).catch(() => undefined))?.workspace.value;
	return (await seenFrom(session, thing, ctx)) ?? (home && (await seenFrom(home, thing, ctx)));
}

/** Whether there is a thing `thing` at all, also one the agents can't reach. */
export async function isThere(thing: ThingId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const place = await ctx.get(ThingPlace, { thing }).catch(() => undefined);
	return typeof place?.workspace.value === "string";
}

type Found = { readonly name: string; readonly kind: KindName };

/** What agents call `tab`: its thing's name as it is now, and no name of one they can't reach. */
async function nameNow({ id, name }: Tab, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	if (id.startsWith("side:")) return name;
	const thing = await tabOf(id as ThingId, session, ctx).catch(() => undefined);
	return thing?.name ?? "something you can't reach";
}

/** `thing` as the agents see it from `workspace`; none where they aren't let in on it. */
async function seenFrom(workspace: WorkspaceId, thing: ThingId, ctx: Ctx<PiRoamPrincipal>): Promise<Found | undefined> {
	const found = await ctx.get(Locate, { ...NOT_ASKED, workspace, thing }).catch(() => undefined);
	const at = found?.located.value;
	if (at?.kind !== "ready" || (at.placement !== "here" && at.placement !== "above") || !at.row.letIn) return undefined;
	return { name: at.row.name, kind: at.row.kind };
}
