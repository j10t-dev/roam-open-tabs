// The page's part: what answers the agent from each open chat, and the tools' switches in Settings.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, CloseIcon } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { AnswerAgent } from "./answer-agent.tsx";
import { OPEN_TABS_SWITCHES, OpenTabsToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { openTabsPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	// It draws nothing. The message box is the one part of a chat that stays while the person looks at another tab, and
	// its row below is the one slot a phone never folds away.
	composerPart(self, { slot: "below", part: openTabsPlugin.id("answer-agent"), component: AnswerAgent });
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
