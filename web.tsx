// The page's part: what answers the agent from each open chat, and the tools' switches in Settings.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, CloseIcon, plugin } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { composerPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { AnswerAgent, FollowTabs } from "./answer-agent.tsx";
import { OPEN_TABS_SWITCHES, OpenTabsToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { openTabsPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	// Neither draws anything. Roam keeps a side entry's commands beside the chat whatever tab is in front, and tells
	// the tabs only inside it, where the row under the message box is the one slot a phone never folds away.
	self.contribute(SessionParts, [
		sidePart({
			token: plugin(openTabsPlugin.name).sidePart<undefined>("answer-agent"),
			title: messages.message("title"),
			icon: CloseIcon,
			opens: "open",
			component: () => null,
			commands: AnswerAgent,
		}),
	]);
	composerPart(self, { slot: "below", part: openTabsPlugin.id("follow-tabs"), component: FollowTabs });
	switchesPage(self, OpenTabsToolsKind, {
		makeRow: CheckRow,
		title: messages.message("title"),
		icon: CloseIcon,
		switches: OPEN_TABS_SWITCHES,
		note: messages.message("note"),
		hiddenLine: messages.message("hidden"),
		labels: { list: { label: messages.message("list") }, close: { label: messages.message("close") } },
	});
});
