// A run's answer and the tabs it names. While the run goes on this notes what its tools made, changed and closed. As
// the answer comes it is read for names: one that can't be opened, or a claim that something is open which nothing named
// bears out, goes back to the agent once, before the answer stands. Once it stands, what it names opens by itself.

import {
	agentTool,
	type Context,
	type Ctx,
	type KindName,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	ThingsList,
	Workspace,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { chord, type GenerationHooks, type ToolHooks } from "@earendil-works/pi-roam/v1/worker";
import { thingOf } from "./arrange.ts";
import type { Tab } from "./arrangement.ts";
import { Chat, type Named } from "./contract.ts";
import { type Nameable, namedIn, picturesIn, saysItIsOpen } from "./named.ts";
import { lookedAtFiles } from "./named-files.ts";

/** The kinds a person looks at. Others, such as instructions or a set of tools, open as settings nobody asked for. */
const LOOKED_AT: readonly string[] = [
	"pi.html-widgets.widget",
	"pi.markdown-documents.document",
	"pi.canvas.board",
	"j10t.viewer-3d.view",
];
/** Your move is opened from its button as a view of its own, and only ever is that one tab. */
const YOUR_MOVE = { kind: "j10t.your-move.list" as KindName, tab: "side:j10t.your-move.list-pane" };

const ASK = agentTool(Workspace.name, "ask");
/** How many tabs one answer opens. */
const OPENS_MAX = 3;
/** How many things a tool's result may name and still be about them: more is a list it only read. */
const ABOUT_MAX = 3;
/** How long the end of a run may wait for this. */
const LIMIT_MS = 6000;
const ID = /\b[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/g;

type Call = Parameters<ToolHooks["afterTool"]>[0];
type Result = Parameters<ToolHooks["afterTool"]>[1];
type Answer = Parameters<GenerationHooks["onYield"]>[0];

export class AnswerTabs {
	readonly #session: SessionId;
	readonly #location: (context: Context) => Promise<Location | undefined>;
	readonly #touched = new Map<string, "used" | "closed">();
	#pictures: readonly string[] = [];
	#hasAsked = false;
	#hasOpened = false;
	#wasSentBack = false;
	#standing: { readonly answer: string; readonly named: readonly Named[] } | undefined;

	constructor(session: SessionId, location: (context: Context) => Promise<Location | undefined>) {
		this.#session = session;
		this.#location = location;
	}

	/** Notes what a tool call of the run was about. */
	note(call: Call, result: Result): void {
		if (result.isError || call.name === "codemode") return;
		const args = JSON.stringify(call.arguments);
		const isClosing = /__(?:arrange|remove|archive)$/.test(call.name);
		const closed = call.name.endsWith("__arrange")
			? JSON.stringify(call.arguments.close ?? [])
			: isClosing
				? args
				: "";
		const given = result.structuredOutput ?? result.output;
		const made = idsIn(JSON.stringify(given ?? null));
		for (const id of [...idsIn(args), ...(made.length <= ABOUT_MAX ? made : [])]) this.#touched.set(id, "used");
		for (const id of idsIn(closed)) this.#touched.set(id, "closed");
		if (/__(?:open|arrange|show)$/.test(call.name)) this.#hasOpened = true;
		if (call.name !== ASK) return;
		this.#hasAsked = true;
		this.#pictures = [...this.#pictures, ...picturesIn(String(call.arguments.question ?? ""))];
	}

	/** Reads `answer` before it stands. Answers what to tell the agent, if it has to answer again. */
	async read(answer: Answer, context: Context): Promise<string | undefined> {
		const text = answer.content.map((part) => (part.type === "text" ? part.text : "")).join("");
		const named = await chord(async (ctx) => this.#namedBy(text, ctx), soon(context));
		const wrong = this.#wrongIn(text, named);
		if (wrong !== undefined && !this.#wasSentBack) {
			this.#wasSentBack = true;
			return wrong;
		}
		this.#standing = { answer: `a:${answer.timestamp}`, named };
		return undefined;
	}

	/** Once the run has ended: opens what its answer named, and keeps that for the row under it. */
	async ended(context: Context): Promise<void> {
		const standing = this.#standing;
		this.#touched.clear();
		this.#pictures = [];
		this.#hasAsked = false;
		this.#hasOpened = false;
		this.#wasSentBack = false;
		this.#standing = undefined;
		if (standing === undefined || standing.named.length === 0) return;
		const open: Tab[] = standing.named
			.filter(({ trouble }) => trouble === null)
			.slice(0, OPENS_MAX)
			.map(({ id, name }) => ({ id, name, by: "agent" }));
		await chord(async (ctx) => {
			const chat = await ctx.get(Chat, { session: this.#session });
			await chat.keepNamed({ answer: standing.answer, named: [...standing.named] }, ctx);
			if (open.length > 0) await chat.change({ open, front: open[0]?.id, by: "itself" }, ctx);
		}, soon(context));
	}

	#wrongIn(text: string, named: readonly Named[]): string | undefined {
		const troubles = named.filter(({ trouble }) => trouble !== null);
		if (troubles.length > 0) {
			const which = troubles.map(({ name, trouble }) => `"${name}": ${trouble}`).join(" ");
			return `Your answer doesn't stand yet: it points the person to something that can't be opened. ${which} Put that right, or say plainly that they can't see it. Then give your whole answer again; say nothing of this note.`;
		}
		if (this.#hasOpened || named.length > 0 || !saysItIsOpen(text)) return undefined;
		return (
			"Your answer doesn't stand yet: it says that something is open or shown beside this chat, but nothing is, as far " +
			"as can be told. Name it exactly as it is called, and it opens by itself as a tab beside this chat; or open it " +
			"first; or say plainly that it isn't open. Then give your whole answer again; say nothing of this note."
		);
	}

	async #namedBy(text: string, ctx: Ctx<PiRoamPrincipal>): Promise<readonly Named[]> {
		const things = await this.#things(text, ctx);
		const files = await lookedAtFiles(text, this.#session, await this.#location(ctx), ctx);
		const ordered = [...namedIn(text, things), ...files].map(({ id, name }) => ({ id, name, trouble: null }));
		const at = (name: string): number => text.indexOf(name);
		ordered.sort((a, b) => at(a.name) - at(b.name));
		const troubled = linkedIn(text).filter((id) => !things.some((thing) => thing.id === id));
		const pictures = this.#pictures.map(
			(id) => things.find((thing) => thing.id === id) ?? { id, name: "the picture" },
		);
		const shown: Named[] = [
			...ordered,
			...pictures.map(({ id, name }) => ({
				id,
				name,
				trouble: things.some((each) => each.id === id) ? null : GONE,
			})),
			...troubled.map((id) => ({ id, name: id, trouble: GONE })),
		];
		return [...new Map(shown.reverse().map((each) => [each.id, each])).values()].reverse();
	}

	/** What the answer may name: what the run was about, this chat's things, and what is open beside other chats. */
	async #things(text: string, ctx: Ctx<PiRoamPrincipal>): Promise<readonly Nameable[]> {
		const known = new Map<string, Nameable>();
		const add = async (id: string, how: Nameable["known"]): Promise<void> => {
			if (known.has(id)) return;
			const thing = await thingOf(id as ThingId, this.#session, ctx);
			if (thing !== undefined && LOOKED_AT.includes(thing.kind)) known.set(id, { id, name: thing.name, known: how });
		};
		for (const id of [...this.#pictures, ...linkedIn(text)]) await add(id, "used");
		for (const [id, how] of this.#touched) await add(id, how);
		for (const row of await rowsOf(this.#session, "" as KindName, "here", ctx)) {
			if (LOOKED_AT.includes(row.kind) && row.letIn && !known.has(row.thing))
				known.set(row.thing, { id: row.thing, name: row.name, known: "here" });
		}
		if (this.#hasAsked) {
			for (const { name } of await rowsOf(this.#session, YOUR_MOVE.kind, "", ctx))
				known.set(YOUR_MOVE.tab, { id: YOUR_MOVE.tab, name, known: "used" });
		}
		const chat = await ctx.get(Chat, { session: this.#session });
		for (const { id } of chat.arrangement.value.tabs) await add(id, "here");
		for (const { id, name } of await chat.elsewhere({}, ctx)) if (text.includes(name)) await add(id, "elsewhere");
		return [...known.values()];
	}
}

const GONE = "there is no such thing, or none you can reach.";

/** The ids in the links of `text` to a thing's own page. */
function linkedIn(text: string): readonly string[] {
	return [...text.matchAll(/\/t\/([0-9a-f-]{36})\b/g)].flatMap(([, id]) => (id === undefined ? [] : [id]));
}

function idsIn(text: string): readonly string[] {
	return [...new Set(text.match(ID) ?? [])];
}

function soon(context: Context): Context {
	return withAbortSignal(AbortSignal.timeout(LIMIT_MS), context);
}

async function rowsOf(session: SessionId, kind: KindName, from: "here" | "", ctx: Ctx<PiRoamPrincipal>) {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind, from });
	const listed = await list.watch(ctx);
	await listed.stop();
	return listed.value.rows;
}
