// The switches of the agents' tools, one value per place that has them, and what is remembered of each chat.

// roam-test: keeps state (what was last open beside a chat, and what is still to close there)

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { serveChats } from "./chats.ts";
import { OPEN_TABS_SWITCHES, OpenTabsToolsKind } from "./contract.ts";
import { openTabsPlugin } from "./plugin.ts";

const switches = openTabsPlugin.thingValue(OpenTabsToolsKind, "switches", switchesValue(OPEN_TABS_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, OpenTabsToolsKind, OPEN_TABS_SWITCHES, switches);
	serveChats(host);
});
