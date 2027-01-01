// What a session's agent gets: where the tools are switched on, two of them and a line on when to use them. Everywhere,
// what an agent shows with Roam's own `open` goes into the chat's arrangement too, and that tool says where it ended up.

import {
	agentTool,
	arr,
	type Context,
	contribute,
	defineFacet,
	obj,
	opt,
	reportError,
	type SessionId,
	type ThingId,
	untilAborted,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	defineExtension,
	GenerationTask,
	hook,
	type ToolExecutionResult,
	ToolTask,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	answered,
	defineTool,
	HarnessPlugins,
	managedPart,
	SessionHarness,
	Shows,
	switchesTools,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { AnswerTabs } from "./answer-tabs.ts";
import { arrange, keep } from "./arrange.ts";
import { TabId } from "./arrangement.ts";
import { OPEN_TABS_SWITCHES, OpenTabsToolsKind } from "./contract.ts";
import { openTabsPlugin } from "./plugin.ts";
import { Answer, answerOf } from "./words.ts";

const LIST = agentTool(OpenTabsToolsKind.name, "list");
const ARRANGE = agentTool(OpenTabsToolsKind.name, "arrange");
const ROAM_OPEN = agentTool(Workspace.name, "open");

/** How long after its hook the event of Roam's `open` may come. */
const ECHO_MS = 1000;

/** For every agent: what happens by itself, so that it says no more than is so. */
const NAMED_OPENS = {
	key: "named-opens",
	render: () =>
		"A widget, document, board or 3D view that your answer calls by its exact name, and a picture, PDF or page it gives " +
		"as a path in backticks, opens by itself as a tab beside this chat, with a button under your answer. So name what the " +
		"person should look at exactly as it is called, and nothing else that way. Say that it is in the tab of that name " +
		"beside this chat; say that it is in front only where a tool told you so.",
};

const WHEN_TO_USE = {
	key: "open-tabs",
	render: () =>
		"The tabs beside this chat belong to the chat: you can arrange them at any time, also while nobody has it open, " +
		`with tools.${ARRANGE}. Put in front what the person should look at now, and close what you opened and they no ` +
		"longer need. Never open more than they asked to see. Tell them that something is open or in front only as the " +
		"answer's `say` puts it.",
};

export default defineFacet((host, self) => {
	switchesTools(self, OpenTabsToolsKind, {
		description: "The tabs beside this chat, which agents may see and arrange where that is switched on.",
		names: OPEN_TABS_SWITCHES,
		seed: "Open tabs",
		scope: "main",
	});
	contribute(host, openTabsPlugin.id("agent"), (part) => {
		const { session } = part.registry(WorkerRuntime).value;
		const list = listTool(session);
		const arrangeTabs = arrangeTool(session);

		// Roam's `switchedTools` with one thing more: the line that says when to use them.
		thingHarness(part, OpenTabsToolsKind, (places) => {
			const use = withTicks(places.at(-1)?.ref, "use");
			if (use === undefined) return {};
			const off = use.disabled.value;
			return {
				tools: [...(off.includes("list") ? [] : [list]), ...(off.includes("close") ? [] : [arrangeTabs])],
				prompt: off.includes("close") ? [] : [WHEN_TO_USE],
				...managedPart(off),
				again: againWhen([use.disabled], (now) => [...now].sort().join()),
			};
		});

		// Whatever shows a thing, Roam's own `open` or another plugin's tool: the pages that are open hear it from Roam,
		// and here the chat keeps it.
		const { shown } = part.get(Shows, {});
		// One after the other: of two things shown, the later one is in front.
		let before: Promise<unknown> = Promise.resolve();
		const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
			const done = before.then(work, work);
			before = done.catch(() => {});
			return done;
		};
		// Roam's `open` is told twice, by its hook and by its event, in either order: the later one must not put its tab
		// back in front of what came since.
		const keptAt = new Map<string, number>();
		part.onLive(async (ctx) => {
			await shown.on(({ value: { thing } }) => {
				const since = Date.now() - (keptAt.get(thing) ?? 0);
				keptAt.delete(thing);
				if (since > ECHO_MS) void inTurn(() => keep(session, thing, ctx)).catch(() => {});
			}, ctx);
			await untilAborted(ctx);
		});
		const whereItIs = async (context: Context): Promise<string> => {
			await before;
			return answerOf(await arrange(session, {}, context)).say;
		};
		const harness = part.registry(SessionHarness);
		const isMain = (conversation: Parameters<typeof conversationKey>[0]): boolean =>
			harness.value?.objects?.agent.main.value === conversationKey(conversation);
		const tabs = new AnswerTabs(session, async (context) => {
			const main = harness.value?.objects?.agent.main.value;
			return main === undefined || main === null ? undefined : harness.value?.location(main, context);
		});
		/** The running scripts that showed something, by their calls. */
		const showing = new Set<string>();
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: openTabsPlugin.id("true-answer"),
				hooks: [
					hook(ToolTask, {
						afterTool: async (call, result, api, context) => {
							if (isMain(api.conversationId)) {
								await tabs.note(call, result, context).catch((error: unknown) => {
									reportError("open-tabs: a question's tabs couldn't be kept", error);
								});
							}
							const shows = call.name === ROAM_OPEN && !result.isError;
							if (shows) {
								// Cast: Roam's tool checked its arguments before it ran.
								const { thing } = call.arguments as { thing: ThingId };
								keptAt.set(thing, Date.now());
								await inTurn(() => keep(session, thing, context)).catch(() => {});
							}
							if (shows && call.parent !== undefined) {
								// A script gets exactly what Roam's tool declares: the truth goes under the script's own output.
								showing.add(call.parent.callId);
								return undefined;
							}
							if (!shows && !showing.delete(call.id)) return undefined;
							// What was shown is shown: where it ended up is only what an agent should know besides.
							return whereItIs(context).then(
								(say) => withLine(result, say),
								() => withLine(result, "where it ended up isn't known, so don't tell them that it is open."),
							);
						},
					}),
					hook(GenerationTask, {
						onYield: async (answer, api, context) => {
							if (!isMain(api.conversationId)) return undefined;
							// Whatever goes wrong here, the answer stands as it is.
							const again = await tabs.read(answer, context).catch((error: unknown) => {
								reportError("open-tabs: an answer's tabs couldn't be read", error);
								return undefined;
							});
							return again === undefined ? undefined : { kind: "continue", continue: again };
						},
						onRunEnd: async (end, api, context) => {
							if (isMain(api.conversationId)) await tabs.ended(end.kind === "answered", context);
						},
					}),
				],
				sections: [NAMED_OPENS],
			}),
		]);
	});
});

/** `result` with where the tab is. */
function withLine(result: ToolExecutionResult, say: string): ToolExecutionResult {
	return {
		...result,
		output: [...(result.output ?? []), { type: "text", text: `The tabs beside this chat: ${say}` }],
	};
}

function listTool(session: SessionId) {
	return defineTool({
		name: LIST,
		description:
			"The tabs beside this chat, never the chat itself: each one's id and name, whether the person can see it now " +
			"(`inFront`) and who opened it. Works also while nobody has the chat open. `say` is where the front one is, in " +
			"words you can pass on.",
		parameters: obj({}),
		structuredOutputSchema: Answer,
		replay: "safe",
		scope: "main",
		execute: async (_args, _api, context) => answered(answerOf(await arrange(session, {}, context))),
	});
}

function arrangeTool(session: SessionId) {
	return defineTool({
		name: ARRANGE,
		description:
			"Arranges the tabs beside this chat in one call: closes those of `close`, opens those of `open`, and puts `front` " +
			"in front (left out: the last of `open`). Works also while nobody has the chat open: they find it like that when " +
			`they come. Ids are things' (from ${agentTool(Workspace.name, "things")}), or from ${LIST}. Closing takes only ` +
			"the tab: what it showed stays. A tab the person opened themselves or is writing in stays open (`kept`), and " +
			"nothing comes in front of one they are writing in. `say` is what came of it, in words you can pass on: say that " +
			"something is open or in front only as it does.",
		parameters: obj({
			open: opt(arr(TabId, { max: 20 })),
			close: opt(arr(TabId, { max: 100 })),
			front: opt(TabId),
		}),
		structuredOutputSchema: Answer,
		replay: "safe",
		scope: "main",
		execute: async (asked, _api, context) => answered(answerOf(await arrange(session, asked, context))),
	});
}
