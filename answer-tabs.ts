// A run's answer and the tabs it names. While the run goes on this notes what its tools made, changed and closed. As
// the answer comes it is read for names: one that can't be opened, or a claim that something is open which nothing named
// bears out, goes back to the agent once, before the answer stands. Once it stands, what it names opens by itself.

import {
	agentTool,
	type Context,
	type Ctx,
	type KindName,
	type PiRoamPrincipal,
	type RequestId,
	type SessionId,
	type ThingId,
	ThingsList,
	Workspace,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { chord, type GenerationHooks, type ToolHooks } from "@earendil-works/pi-roam/v1/worker";
import { staysClosed, type Tab } from "./arrangement.ts";
import { Chat, type Named } from "./contract.ts";
import { type Nameable, namedIn, picturesIn, saysItIsOpen } from "./named.ts";
import { lookedAtFiles } from "./named-files.ts";
import { isThere, thingOf } from "./things.ts";
import { YOUR_MOVE } from "./your-move.ts";

/** The kinds a person looks at. Others, such as instructions or a set of tools, open as settings nobody asked for. */
const LOOKED_AT: readonly string[] = [
	"pi.html-widgets.widget",
	"pi.markdown-documents.document",
	"pi.canvas.board",
	"j10t.viewer-3d.view",
];

const ASK = agentTool(Workspace.name, "ask");
/** How many tabs one answer opens. */
const OPENS_MAX = 3;
/** How many things a tool's result may name and still be about them: more is a list it only read. */
const ABOUT_MAX = 3;
/** How long the end of a run may wait for this. */
const LIMIT_MS = 3000;
const ID = /\b[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/g;

/** What an answer named, as the chat keeps it and as its tab is called. */
type Spoken = { readonly kept: Named; readonly tab: string; readonly isMentioned: boolean };

type Call = Parameters<ToolHooks["afterTool"]>[0];
type Result = Parameters<ToolHooks["afterTool"]>[1];
type Answer = Parameters<GenerationHooks["onYield"]>[0];

export class AnswerTabs {
	readonly #session: SessionId;
	readonly #location: (context: Context) => Promise<Location | undefined>;
	readonly #touched = new Map<string, "used" | "closed">();
	#pictures: readonly string[] = [];
	#questions: readonly RequestId[] = [];
	/** What the run opened by its own calls. */
	#opened: readonly string[] = [];
	#hasOpened = false;
	#wasSentBack = false;
	#standing: { readonly answer: string; readonly spoken: readonly Spoken[] } | undefined;

	constructor(session: SessionId, location: (context: Context) => Promise<Location | undefined>) {
		this.#session = session;
		this.#location = location;
	}

	/** Notes what a tool call of the run was about; a question it raised is followed from then on. */
	async note(call: Call, result: Result, context: Context): Promise<void> {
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
		if (/__(?:open|arrange|show)$/.test(call.name)) {
			this.#hasOpened = true;
			this.#opened = [...this.#opened, ...idsIn(args).filter((id) => !idsIn(closed).includes(id))];
		}
		if (call.name !== ASK) return;
		const question = raisedBy(result);
		this.#pictures = [...this.#pictures, ...picturesIn(String(call.arguments.question ?? ""))];
		if (question === undefined) return;
		this.#questions = [...this.#questions, question];
		const shows = withoutYourMove([...this.#pictures, ...this.#opened]);
		await chord(
			async (ctx) => (await ctx.get(Chat, { session: this.#session })).asked({ question, shows }, ctx),
			withAbortSignal(AbortSignal.timeout(LIMIT_MS), context),
		);
	}

	/** Reads `answer` before it stands. Answers what to tell the agent, if it has to answer again. */
	async read(answer: Answer, context: Context): Promise<string | undefined> {
		const text = answer.content.map((part) => (part.type === "text" ? part.text : "")).join("");
		this.#standing = undefined;
		const limit = AbortSignal.timeout(LIMIT_MS);
		const { spoken, wrong } = await chord(
			async (ctx) => {
				const named = await this.#namedBy(text, ctx);
				return { spoken: named, wrong: await this.#wrongIn(text, named, ctx) };
			},
			withAbortSignal(limit, context),
		);
		// Cut short, what wasn't found may well be there.
		limit.throwIfAborted();
		// Also of one that goes back: a message sent meanwhile makes it stand.
		this.#standing = { answer: `a:${answer.timestamp}`, spoken };
		if (wrong === undefined || this.#wasSentBack) return undefined;
		this.#wasSentBack = true;
		return wrong;
	}

	/** Once the run has ended: opens what its answer named, and keeps that for the row under it. */
	async ended(hasAnswered: boolean, context: Context): Promise<void> {
		const standing = hasAnswered ? this.#standing : undefined;
		this.#touched.clear();
		const questions = this.#questions;
		const opened = this.#opened;
		this.#pictures = [];
		this.#questions = [];
		this.#opened = [];
		this.#hasOpened = false;
		this.#wasSentBack = false;
		this.#standing = undefined;
		const spoken = standing?.spoken ?? [];
		const mentioned = spoken.filter(({ isMentioned }) => isMentioned).map(({ kept }) => kept.id);
		const open: Tab[] = spoken
			.filter(({ kept }) => kept.trouble === null)
			.slice(0, OPENS_MAX)
			.map(({ kept, tab }) => ({ id: kept.id, name: tab, by: "agent" }));
		await chord(
			async (ctx) => {
				const chat = await ctx.get(Chat, { session: this.#session });
				const shows = withoutYourMove([...opened, ...open.map(({ id }) => id)]);
				for (const question of questions) await chat.alsoShows({ question, shows }, ctx);
				if (standing === undefined || spoken.length === 0) return;
				await chat.keepNamed({ answer: standing.answer, named: spoken.map(({ kept }) => kept) }, ctx);
				if (open.length > 0) await chat.change({ open, mentioned, front: open[0]?.id, by: "itself" }, ctx);
			},
			withAbortSignal(AbortSignal.timeout(LIMIT_MS), context),
		);
	}

	async #wrongIn(text: string, spoken: readonly Spoken[], ctx: Ctx<PiRoamPrincipal>): Promise<string | undefined> {
		const troubles = spoken.map(({ kept }) => kept).filter(({ trouble }) => trouble !== null);
		if (troubles.length > 0) {
			const which = troubles.map(({ id, trouble }) => `${id}: ${trouble}`).join(" ");
			return `Your answer doesn't stand yet: it points the person to something that can't be opened. ${which} Put that right, or say plainly that they can't see it. Then give your whole answer again; say nothing of this note.`;
		}
		if (this.#hasOpened || !saysItIsOpen(text)) return undefined;
		const chat = await ctx.get(Chat, { session: this.#session });
		const now = chat.arrangement.value;
		const closed = spoken.filter(({ kept, isMentioned }) => staysClosed(now, kept.id, isMentioned));
		if (closed.length > 0) {
			const which = closed.map(({ tab }) => `"${tab}"`).join(", ");
			return `Your answer doesn't stand yet: it says that something is open which isn't: ${which}. Its tab was closed, by the person or because the question it was shown for is over. Say nothing of it being open, or open it first if they still need it. Then give your whole answer again; say nothing of this note.`;
		}
		// It may speak of one of those that are open: which, can't be told.
		if (spoken.length > 0 || now.tabs.length > 0) return undefined;
		return (
			"Your answer doesn't stand yet: it says that something is open or shown beside this chat, but nothing is, as far " +
			"as can be told. Name it exactly as it is called, and it opens by itself as a tab beside this chat; or open it " +
			"first; or say plainly that it isn't open. Then give your whole answer again; say nothing of this note."
		);
	}

	async #namedBy(text: string, ctx: Ctx<PiRoamPrincipal>): Promise<readonly Spoken[]> {
		const location = await this.#location(ctx);
		const [things, files] = await Promise.all([
			this.#things(text, ctx),
			lookedAtFiles(text, this.#session, location, ctx),
		]);
		const inWords = [...namedIn(text, things), ...files].sort((a, b) => a.at - b.at);
		const pictures = things.filter(({ id }) => this.#pictures.includes(id));
		// It says that something is shown, without a name: the one thing it worked on is that.
		const used = things.filter(({ known, id }) => known === "used" && id !== YOUR_MOVE.tab);
		const implied = inWords.length + pictures.length === 0 && used.length === 1 && saysItIsOpen(text) ? used : [];
		const spoken = [...inWords, ...pictures, ...implied].map(({ id, name }) => ({
			// Whoever may read the chat reads this, also who may not see the thing: no name the answer doesn't give.
			kept: { id, name: text.includes(name) ? name : WITHOUT_NAME, trouble: null },
			tab: name,
			isMentioned: this.#touched.get(id) !== "used" && !this.#pictures.includes(id),
		}));
		const first = spoken.filter(({ kept }, at) => spoken.findIndex((each) => each.kept.id === kept.id) === at);
		return [...first, ...(await this.#gone(text, things, ctx))];
	}

	/** What the answer links to or its question shows that isn't there. */
	async #gone(text: string, things: readonly Nameable[], ctx: Ctx<PiRoamPrincipal>): Promise<readonly Spoken[]> {
		const asked = [...new Set([...linkedIn(text), ...this.#pictures])];
		const unknown = asked.filter((id) => !things.some((thing) => thing.id === id));
		const there = await Promise.all(unknown.map((id) => isThere(id as ThingId, ctx)));
		return unknown
			.filter((_, at) => there[at] === false)
			.map((id) => ({ kept: { id, name: WITHOUT_NAME, trouble: GONE }, tab: WITHOUT_NAME, isMentioned: true }));
	}

	/** What the answer may name: what the run was about, this chat's things, and what is open beside other chats. */
	async #things(text: string, ctx: Ctx<PiRoamPrincipal>): Promise<readonly Nameable[]> {
		const chat = await ctx.get(Chat, { session: this.#session });
		const [rows, moves, elsewhere] = await Promise.all([
			rowsOf(this.#session, "" as KindName, "here", ctx),
			this.#questions.length > 0 ? rowsOf(this.#session, YOUR_MOVE.kind, "", ctx) : [],
			chat.elsewhere({}, ctx),
		]);
		// The surest first: what is known of a thing already stays.
		const how = new Map<string, Nameable["known"]>();
		const add = (ids: Iterable<string>, known: Nameable["known"]): void => {
			for (const id of ids) if (!how.has(id)) how.set(id, known);
		};
		add([...this.#pictures, ...linkedIn(text)], "used");
		for (const [id, known] of this.#touched) add([id], known);
		const here = rows.filter((row) => LOOKED_AT.includes(row.kind) && row.letIn);
		add(
			chat.arrangement.value.tabs.map(({ id }) => id),
			"here",
		);
		add(
			elsewhere
				.filter(({ id, name }) => text.includes(name) && !here.some(({ thing }) => thing === id))
				.map(({ id }) => id),
			"elsewhere",
		);
		const asked = await Promise.all(
			[...how].map(async ([id, known]) => {
				const thing = await thingOf(id as ThingId, this.#session, ctx);
				return thing !== undefined && LOOKED_AT.includes(thing.kind) ? [{ id, name: thing.name, known }] : [];
			}),
		);
		return [
			...asked.flat(),
			...here
				.filter(({ thing }) => !how.has(thing))
				.map(({ thing, name }) => ({ id: thing, name, known: "here" as const })),
			...moves.slice(0, 1).map(({ name }) => ({ id: YOUR_MOVE.tab, name, known: "used" as const })),
		];
	}
}

const GONE = "there is no such thing, or none you can reach.";
/** What a button or a line says of a thing that the answer shows without its name. */
const WITHOUT_NAME = "What this shows";

/** The ids in the links of `text` to a thing's own page. */
function linkedIn(text: string): readonly string[] {
	return [...text.matchAll(/\/t\/([0-9a-f-]{36})\b/g)].flatMap(([, id]) => (id === undefined ? [] : [id]));
}

/** `shown`, each once: Your move stays, whatever question is over. */
function withoutYourMove(shown: readonly string[]): string[] {
	return [...new Set(shown)].filter((id) => id !== YOUR_MOVE.tab);
}

/** The question a call of `ASK` raised. */
function raisedBy({ output, structuredOutput }: Result): RequestId | undefined {
	const receipt = JSON.stringify(structuredOutput ?? output ?? null).replaceAll("\\", "");
	// Cast: Roam's own tool answers with the id it gave the question.
	return /"request"\s*:\s*"([^"]+)"/.exec(receipt)?.[1] as RequestId | undefined;
}

function idsIn(text: string): readonly string[] {
	return [...new Set(text.match(ID) ?? [])];
}

async function rowsOf(session: SessionId, kind: KindName, from: "here" | "", ctx: Ctx<PiRoamPrincipal>) {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind, from });
	const listed = await list.watch(ctx);
	await listed.stop();
	return listed.value.rows;
}
