// The layout Roam draws around each chat, passed on as it is, so that its tabs can be seen whatever is in front, and one
// shown in its panel with Roam's own edit, which takes neither the cursor nor a step of the browser's Back.

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import type { ComponentToken } from "@earendil-works/pi-roam/v1/web/kit";
import { groupsOf, PaneLayout, type PaneLayoutProps, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { type ComponentType, useEffect } from "react";
import { tellChatTabs } from "./chat-tabs.ts";
import { openTabsPlugin } from "./plugin.ts";

/** The chat's own pane, which Roam never closes. */
const CHAT = "transcript";

/** Ours, with Roam's own inside: after an update of this plugin the one before is still what the registry has. */
type Layout = ComponentType<PaneLayoutProps> & { readonly drawsWith?: ComponentType<PaneLayoutProps> };

/** Draws Roam's own layout in ours on every page. Without one to draw, all stays as it is. */
export function wrapLayout(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, openTabsPlugin.id("area-layout"), (self) => {
		const token: ComponentToken<PaneLayoutProps> = PaneLayout;
		// Cast: the registry keeps a component under its token's name, with the token's props.
		const found = self.registry(Components).value.get(token.name)?.value.component as Layout | undefined;
		if (found === undefined) return;
		const ours = Object.assign(layoutOver(found.drawsWith ?? found), { drawsWith: found.drawsWith ?? found });
		self.contribute(Components, [componentOf(PaneLayout, ours, { replaces: true })]);
	});
}

function layoutOver(RoamsOwn: ComponentType<PaneLayoutProps>): ComponentType<PaneLayoutProps> {
	return function LayoutWithTabsTold(props: PaneLayoutProps) {
		return (
			<>
				<RoamsOwn {...props} />
				{props.panes.some(({ pane }) => pane === CHAT) ? <Telling {...props} /> : null}
			</>
		);
	};
}

/** Draws nothing: tells the tabs around a chat. */
function Telling({ panes, tree, focused, onChange, onClose }: PaneLayoutProps) {
	const area = useSessionTabs()?.area;
	useEffect(() => {
		const session = area?.current?.closest("[data-coding-session]")?.getAttribute("data-coding-session");
		if (session === null || session === undefined) return;
		// A preview makes way for the next one by itself: it is the chat's once the person keeps it.
		const groups = groupsOf(tree);
		const pending = groups.map((group) => group.pending);
		const order = panesOf(tree);
		const tabs = panes
			.filter(({ pane, closable }) => closable && !pending.includes(pane))
			.map(({ pane, title, unseen }) => ({ pane, title, unseen: unseen === true }))
			.sort((a, b) => order.indexOf(a.pane) - order.indexOf(b.pane));
		return tellChatTabs(session, "layout", {
			tabs,
			at: tabs.find(({ pane }) => pane === focused)?.pane,
			preview:
				groups.find(({ active, pending: preview }) => preview !== null && active === preview)?.active ?? undefined,
			close: onClose,
			show: (pane) => onChange({ kind: "activate", pane }),
		});
	}, [area, panes, tree, focused, onChange, onClose]);
	return null;
}
