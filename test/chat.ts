// A real Roam with a page on it, for the cases of a file: chats whose scripted agent opens, lists and closes tabs.

import { cpSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type KindName,
	type PiRoamPrincipal,
	type SessionId,
	SIGN_IN_STORAGE,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	type Viewport,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { OpenTabsToolsKind } from "../contract.ts";
import { openTabsPlugin } from "../plugin.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** What the agent of a chat does when it is spoken to, in order; documents go by their names. */
export type Step =
	| { readonly does: "open"; readonly names: readonly string[] }
	| { readonly does: "list" }
	/** Takes back the question it raised last. */
	| { readonly does: "withdraw" }
	| ({ readonly does: "arrange" } & Arranging)
	| {
			readonly does: "say";
			/** The documents it reads first, as an agent that worked on them has. */
			readonly names: readonly string[];
			/** Its answers, one after the other: it only gets to the next when one doesn't stand. */
			readonly answers: readonly string[];
			/** A question it raises with the last of `names` as its picture. */
			readonly asks?: string;
	  };
export type Arranging = {
	readonly open?: readonly string[];
	readonly close?: readonly string[];
	readonly front?: string;
};

/** Roam's own open, as every agent has it. */
export const roamOpens = (...names: string[]): Step => ({ does: "open", names });
export const withdraws: Step = { does: "withdraw" };
export const lists: Step = { does: "list" };
/** Works on the documents `names` and answers `answers`, without a word or call about tabs. */
export const says = (names: readonly string[], ...answers: string[]): Step => ({ does: "say", names, answers });
export const arranges = (asked: Arranging): Step => ({ does: "arrange", ...asked });

export type Roam = {
	readonly page: OpenedPage;
	/** A chat whose agent takes `steps`, with a document for each name in them, and the tools on unless told otherwise. */
	chat(
		steps: readonly Step[],
		options?: {
			readonly toolsOn?: boolean;
			readonly alone?: boolean;
			readonly ids?: Readonly<Record<string, string>>;
		},
	): Promise<Chat>;
	/** Installs the plugin while Roam runs and pages are open, and switches the tools on in `chat`. */
	install(chat: Chat): Promise<void>;
	/** Stops Roam and starts it again on what it stored; answers how to open one of its paths on the page then. */
	restart(): Promise<(path: string) => Promise<void>>;
	close(): Promise<void>;
};

export type Chat = {
	readonly session: SessionId;
	readonly path: string;
	/** Shows the chat on the page. */
	show(viewport?: Viewport): Promise<void>;
	/** Speaks to the agent, which takes its next step: what its tool answered, documents by their names. */
	next(): Promise<unknown>;
	/** What was said in the chat last, by whom ever, as the transcript has it. */
	transcript(): string;
	/** What the agent was told before its first step. */
	toldAgent(): Promise<string>;
	/** The view of document `name` on the page, as a selector. */
	view(name: string): string;
	id(name: string): string;
};

/** `ownServer` says why no other file's case may share it; `without`, that the plugin comes later (`install`). */
export async function openRoam(ownServer?: string, { without = false } = {}): Promise<Roam> {
	const page = await openPage(
		{
			plugins: without ? [TEST_MODEL_PROVIDER] : [ROOT, TEST_MODEL_PROVIDER],
			leaveOut: ["onboarding"],
			as: owner,
			viewport: DESKTOP,
			...(ownServer === undefined ? {} : { ownServer }),
		},
		context,
	);
	let restarted: TestServer | undefined;
	return {
		page,
		async install({ session }) {
			cpSync(ROOT, join(page.server.userRoot, "open-tabs"), {
				recursive: true,
				filter: (source) => !["node_modules", ".git", "test"].includes(basename(source)),
			});
			await page.server.apply(context);
			await page.server.host.root(async (ctx) => {
				const by = { kind: "person", person: page.as.person } as const;
				const tools = { workspace: session, name: "Open tabs", input: { disabled: [] }, by };
				await makeThing(await ctx.get(Things, {}), OpenTabsToolsKind, tools, ctx);
			}, context);
		},
		async restart() {
			const { browser } = page;
			const token = await browser.evaluate<string>(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
			restarted = await page.server.restart(context);
			const origin = `http://127.0.0.1:${restarted.port}`;
			await browser.open(`${origin}/_pi-roam/signed-in`);
			await browser.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
			return (path) => browser.open(`${origin}${path}`);
		},
		chat: (steps, { toolsOn = true, alone = false, ids: known = {} } = {}) =>
			newChat(page, steps, { toolsOn, alone, known }),
		async close() {
			await page.close(context);
			await restarted?.close(context);
		},
	};
}

async function newChat(
	page: OpenedPage,
	steps: readonly Step[],
	{
		toolsOn,
		alone,
		known,
	}: { readonly toolsOn: boolean; readonly alone: boolean; readonly known: Readonly<Record<string, string>> },
): Promise<Chat> {
	const { server, as, browser } = page;
	const by = { kind: "person", person: as.person } as const;
	const names = [...new Set(steps.flatMap((step) => namesIn(step)))];
	const { pi, documents } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const documents = new Map<string, string>(Object.entries(known));
		for (const name of names) {
			if (documents.has(name)) continue;
			const made = await makeThing(things, DocumentKind, { workspace: pi, name, input: {}, by }, ctx);
			documents.set(name, made.thing);
		}
		return { pi, documents };
	}, context);
	const script = steps.flatMap((step, at) => [
		callAnswer("codemode", { code: codeOf(step, (name) => documents.get(name)!) }),
		...(step.does === "say" ? step.answers.slice(0, -1) : []),
		step.does === "say" ? `${step.answers.at(-1)} ${done(at)}` : done(at),
	]);
	const provider = await testModelProvider(server, { workspace: pi, by: as, script }, context);
	const session = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const place = alone ? await placeOfItsOwn(pi, provider, ctx) : pi;
		const made = { workspace: place, name: "Bracket", input: { model }, by };
		const session = sessionOf((await makeWorkspace(things, SessionWorkspace, made, ctx)).workspace);
		if (toolsOn) {
			const tools = { workspace: session, name: "Open tabs", input: { disabled: [] }, by };
			await makeThing(things, OpenTabsToolsKind, tools, ctx);
		}
		return session;
	}, context);
	const path = `/at/w/${session}?from=pi.coding.app`;
	let taken = 0;
	let transcript: readonly Entry[] = [];

	return {
		session,
		path,
		async show(viewport = DESKTOP) {
			await browser.size(viewport);
			await page.open(path);
			await browser.settled("[data-composer-field]");
		},
		async next() {
			transcript = await speak(page, session, done(taken++));
			const result = transcript.findLast(({ kind }) => kind === "pi.tool-result");
			const text = result?.model?.[0]?.content.map((part) => part.text ?? "").join("\n") ?? "";
			const named = [...documents].reduce((words, [name, id]) => words.replaceAll(id, name), text);
			const answer = named.split("\n").find((line) => line.startsWith("{"));
			if (answer === undefined) return named;
			// What stands under a script's own output, for a tool that can't say it itself.
			const under = /^The tabs beside this chat: (.*)$/m.exec(named)?.[1];
			return { ...JSON.parse(answer), ...(under === undefined ? {} : { say: under }) };
		},
		transcript: () => JSON.stringify(transcript),
		async toldAgent() {
			return JSON.stringify(transcript.filter(({ kind }) => kind === "pi.system"));
		},
		view: (name) => `[data-coding-view="thing:${documents.get(name)}"]`,
		id: (name) => documents.get(name)!,
	};
}

/** The agent's words once it took step `at`. */
function done(at: number): string {
	return `Step ${at + 1} is done.`;
}

function codeOf(step: Step, id: (name: string) => string): string {
	switch (step.does) {
		case "open":
			return [
				"const answers = [];",
				...step.names.map(
					(name) =>
						`answers.push(await tools.pi__things__workspace__open({ thing: ${JSON.stringify(id(name))} }));`,
				),
				"return JSON.stringify(answers.at(-1));",
			].join("\n");
		case "say":
			return [
				...step.names.map(
					(name) =>
						`await tools.pi__markdown_documents__document__read({ document: ${JSON.stringify(id(name))} });`,
				),
				...(step.asks === undefined
					? []
					: [
							`await tools.pi__things__workspace__ask({ question: ${JSON.stringify(`${step.asks}\npicture: ${id(step.names.at(-1)!)}`)}, choices: ["Yes", "No"] });`,
						]),
			].join("\n");
		case "withdraw":
			return "const { rows } = await tools.pi__things__workspace__requests({}); await tools.pi__things__workspace__withdraw({ request: rows[0].request });";
		case "list":
			return "return JSON.stringify(await tools.j10t__open_tabs__tools__list({}));";
		case "arrange": {
			const { open, close, front } = step;
			const asked = { open: open?.map(id), close: close?.map(id), front: front && id(front) };
			return `return JSON.stringify(await tools.j10t__open_tabs__tools__arrange(${JSON.stringify(asked)}));`;
		}
	}
}

function namesIn(step: Step): readonly string[] {
	switch (step.does) {
		case "open":
		case "say":
			return step.names;
		case "list":
		case "withdraw":
			return [];
		case "arrange":
			return [...(step.open ?? []), ...(step.close ?? []), ...(step.front === undefined ? [] : [step.front])];
	}
}

type Entry = {
	readonly kind: string;
	readonly model?: readonly { readonly content: readonly { readonly text?: string }[] }[];
};

/** Writes to `session` as the page's person, and waits for the agent's words `answer`: the transcript then. */
async function speak({ server, as }: OpenedPage, session: SessionId, answer: string): Promise<readonly Entry[]> {
	return (await server.client(as, context)).root(async (ctx) => {
		const agent = await agentOf(session, ctx);
		const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
		const conversation = await ctx.get(AgentConversation, { session, conversation: main });
		await withTicks(conversation, "send")!.submit(
			{ parts: ["Go on."], whenBusy: "followUp", requestId: uuidv7() },
			ctx,
		);
		const { view } = withTicks(conversation, "read")!;
		const shown = await until(
			view,
			(now) => JSON.stringify(now ?? "").includes(answer),
			within(`the agent's "${answer}"`, ctx),
		);
		// Cast: the view is the transcript as the page gets it, whose entries the harness writes.
		return (shown as { readonly entries: readonly Entry[] }).entries;
	}, context);
}

/** A place that takes from above only its model, scripts and the places tools, as a workspace for one kind of work may. */
async function placeOfItsOwn(pi: WorkspaceId, model: string, ctx: Ctx<PiRoamPrincipal>): Promise<WorkspaceId> {
	const made = { workspace: pi, name: "Printing", input: { folder: ids.folder("/tmp") }, by: BY_PI };
	const { workspace } = await makeWorkspace(await ctx.get(Things, {}), Project, made, ctx);
	const { list } = await ctx.get(ThingsList, { workspace, kind: "" as KindName, from: "" });
	const { rows } = await until(list, (now) => now.rows.length > 5, within("what comes from above", ctx));
	const hide = withTicks(await ctx.get(Workspace, { workspace }), "hide")!;
	for (const { thing, from, kind } of rows)
		if (from !== null && thing !== model && !AGENTS_NEED.includes(kind))
			await hide.hideThing({ thing, shown: false }, ctx);
	return workspace;
}

const AGENTS_NEED: readonly string[] = ["pi.harness.codemode", "pi.harness.places", DocumentKind.name];
const BY_PI = { kind: "plugin", plugin: openTabsPlugin.name } as const;

async function agentOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the session's agent", ctx));
	return ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
}
