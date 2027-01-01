// A real Roam with a page on it, for the cases of a file: chats whose scripted agent opens, lists and closes tabs.

import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	withTicks,
} from "@earendil-works/pi-roam/v1";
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
	testModelProvider,
	type Viewport,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { OpenTabsToolsKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** What the agent of a chat does when it is spoken to, in order; documents go by their names. */
export type Step =
	| { readonly does: "open"; readonly names: readonly string[] }
	| { readonly does: "list" }
	| { readonly does: "close"; readonly names: readonly string[] };

export const opens = (...names: string[]): Step => ({ does: "open", names });
export const lists: Step = { does: "list" };
export const closes = (...names: string[]): Step => ({ does: "close", names });

export type Roam = {
	readonly page: OpenedPage;
	/** A chat whose agent takes `steps`, with a document for each name in them, and the tools on unless told otherwise. */
	chat(steps: readonly Step[], options?: { readonly toolsOn?: boolean }): Promise<Chat>;
	close(): Promise<void>;
};

export type Chat = {
	readonly session: SessionId;
	readonly path: string;
	/** Shows the chat on the page. */
	show(viewport?: Viewport): Promise<void>;
	/** Speaks to the agent, which takes its next step: what its tool answered, documents by their names. */
	next(): Promise<unknown>;
	/** What the agent was told before its first step. */
	toldAgent(): Promise<string>;
	/** The view of document `name` on the page, as a selector. */
	view(name: string): string;
	id(name: string): string;
};

export async function openRoam(): Promise<Roam> {
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER], leaveOut: ["onboarding"], as: owner, viewport: DESKTOP },
		context,
	);
	return {
		page,
		chat: (steps, { toolsOn = true } = {}) => newChat(page, steps, toolsOn),
		close: () => page.close(context),
	};
}

async function newChat(page: OpenedPage, steps: readonly Step[], toolsOn: boolean): Promise<Chat> {
	const { server, as, browser } = page;
	const by = { kind: "person", person: as.person } as const;
	const names = [...new Set(steps.flatMap((step) => (step.does === "list" ? [] : step.names)))];
	const { pi, documents } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const documents = new Map<string, string>();
		for (const name of names) {
			const made = await makeThing(things, DocumentKind, { workspace: pi, name, input: {}, by }, ctx);
			documents.set(name, made.thing);
		}
		return { pi, documents };
	}, context);
	const script = steps.flatMap((step, at) => [
		callAnswer("codemode", { code: codeOf(step, (name) => documents.get(name)!) }),
		done(at),
	]);
	const provider = await testModelProvider(server, { workspace: pi, by: as, script }, context);
	const session = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const made = { workspace: pi, name: "Bracket", input: { model }, by };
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
			const text = result?.model?.[0]?.content.map((part) => part.text ?? "").join("") ?? "";
			const answered = text.split("Output:\n")[1]?.trim() ?? text;
			if (!answered.startsWith("{")) return answered;
			return JSON.parse([...documents].reduce((named, [name, id]) => named.replaceAll(id, name), answered));
		},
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
			return step.names
				.map((name) => `await tools.pi__things__workspace__open({ thing: ${JSON.stringify(id(name))} });`)
				.join("\n");
		case "list":
			return "return JSON.stringify(await tools.j10t__open_tabs__tools__list({}));";
		case "close":
			return `return JSON.stringify(await tools.j10t__open_tabs__tools__close({ tabs: ${JSON.stringify(step.names.map(id))} }));`;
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

async function agentOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the session's agent", ctx));
	return ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
}
