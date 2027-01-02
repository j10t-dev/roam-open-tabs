// The page's part: what answers the agent from each open chat, and the tools' switches in Settings.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, CloseIcon, Components, componentOf, plugin } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { AnswerFoot, composerPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { wrapLayout } from "./area-layout.tsx";
import { OPEN_TABS_SWITCHES, OpenTabsToolsKind } from "./contract.ts";
import { findAnywhere } from "./find-anywhere.tsx";
import { FollowArrangement, TellTabs } from "./follow-chat.tsx";
import { messages } from "./messages.ts";
import { FootWithTabs } from "./named-row.tsx";
import { openTabsPlugin } from "./plugin.ts";
import { keepFrontTabsInSight } from "./tab-row.tsx";

export default defineFacet((host, self) => {
	self.contribute(Translations, messages.translations);
	wrapLayout(host);
	keepFrontTabsInSight(host);
	findAnywhere(self);
	// Neither draws anything. Roam keeps a side entry's commands beside the chat whatever tab is in front. On a phone it
	// tells the tabs only inside the chat, where the row under the message box is the one slot it never folds away.
	self.contribute(SessionParts, [
		sidePart({
			token: plugin(openTabsPlugin.name).sidePart<undefined>("follow"),
			title: messages.message("title"),
			icon: CloseIcon,
			opens: "open",
			component: () => null,
			commands: FollowArrangement,
		}),
	]);
	composerPart(self, { slot: "below", part: openTabsPlugin.id("tell-tabs"), component: TellTabs });
	self.contribute(Components, [componentOf(AnswerFoot, FootWithTabs, { replaces: true })]);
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
