// What a session's agent gets where the tools are switched on: two tools, and a line on when to use them.

import { agentTool, arr, defineFacet, obj, withTicks } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	answered,
	defineTool,
	managedPart,
	switchesTools,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ChatPages, serveChatPages } from "./chat-pages.ts";
import { OPEN_TABS_SWITCHES, OpenTabsToolsKind, TabId } from "./contract.ts";
import { CloseResult, closeResult, ListResult, listResult } from "./results.ts";

const LIST = agentTool(OpenTabsToolsKind.name, "list");
const CLOSE = agentTool(OpenTabsToolsKind.name, "close");

const WHEN_TO_USE = {
	key: "open-tabs",
	render: () =>
		"Tabs beside this chat: open what the person should look at now, and close what you opened and they no longer " +
		`need (tools.${CLOSE}). Never open more than they asked to see.`,
};

export default defineFacet((host, self) => {
	serveChatPages(host);
	switchesTools(self, OpenTabsToolsKind, {
		description: "The tabs open beside this chat, which agents may list and close where that is switched on.",
		names: OPEN_TABS_SWITCHES,
		seed: "Open tabs",
		scope: "main",
	});
	// Roam's `switchedTools` with one thing more: the line that says when to use them.
	thingHarness(self, OpenTabsToolsKind, (places) => {
		const use = withTicks(places.at(-1)?.ref, "use");
		if (use === undefined) return {};
		const off = use.disabled.value;
		return {
			tools: [...(off.includes("list") ? [] : [LIST_TOOL]), ...(off.includes("close") ? [] : [CLOSE_TOOL])],
			prompt: off.includes("close") ? [] : [WHEN_TO_USE],
			...managedPart(off),
			again: againWhen([use.disabled], (now) => [...now].sort().join()),
		};
	});
});

const LIST_TOOL = defineTool({
	name: LIST,
	description:
		"Lists the tabs open beside this chat on every page that shows it now, never the chat itself: each one's id, its " +
		"name, whether the person can see it now (`inFront`), and why it would stay if you closed it (`stays`). `note` " +
		"says when no page shows the chat, and the list is what was open when one last did.",
	parameters: obj({}),
	structuredOutputSchema: ListResult,
	replay: "safe",
	scope: "main",
	execute: async (_args, _api, context) =>
		answered(listResult(await chord(async (ctx) => (await ctx.get(ChatPages, {})).ask({ close: [] }, ctx), context))),
});

const CLOSE_TOOL = defineTool({
	name: CLOSE,
	description:
		"Closes tabs beside this chat. Only the tab goes: what it showed stays, and can be opened again. A tab the person " +
		`opened themselves or is writing in stays open. \`tabs\` are ids from ${LIST}; for a thing you opened, the id you ` +
		"opened it with. Answers which were `closed`, which weren't and `why` (`kept`, also those not open), and what is " +
		"`stillOpen`. While no page shows the chat they are in `closesLater`: they go as soon as the person is back.",
	parameters: obj({ tabs: arr(TabId, { min: 1, max: 100 }) }),
	structuredOutputSchema: CloseResult,
	scope: "main",
	execute: async ({ tabs }, _api, context) =>
		answered(
			closeResult(
				tabs,
				await chord(async (ctx) => (await ctx.get(ChatPages, {})).ask({ close: tabs }, ctx), context),
			),
		),
});
