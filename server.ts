// The switches of the agents' tools, one value per place that has them.

// roam-test: keeps no state (the switches are a stored value of their thing)

import { allow, constant, defineFacet, deny } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { OPEN_TABS_SWITCHES, OpenChats, OpenTabsToolsKind } from "./contract.ts";
import { openTabsPlugin } from "./plugin.ts";

const switches = openTabsPlugin.thingValue(OpenTabsToolsKind, "switches", switchesValue(OPEN_TABS_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, OpenTabsToolsKind, OPEN_TABS_SWITCHES, switches);
	host.serve(
		OpenChats,
		({ session }, _principal, _admitted, self) => ({
			// Every page that shows a chat holds its `SessionPresence`.
			pages: self.derive(
				[host.references(SessionPresence)],
				([open]) => open.filter(({ params }) => params.session === session).length,
			),
		}),
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("only a session's own worker asks who has its chat open"),
				),
		},
	);
});
