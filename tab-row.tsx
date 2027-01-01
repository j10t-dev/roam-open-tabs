// Each row of tabs, drawn by Roam as it is, with the tab in front always in sight: Roam scrolls its row only for a tab
// picked from the row's menu, so one that an agent, a narrower panel or a new tab pushed out keeps its title hidden.

import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { PaneTabBar, type PaneTabBarProps } from "@earendil-works/pi-roam/v1/web/layout";
import { type ComponentType, useCallback, useLayoutEffect, useRef } from "react";
import { openTabsPlugin } from "./plugin.ts";
import { wrapComponent } from "./wrap-component.ts";

/** Draws Roam's own rows of tabs in ours on every page. */
export function keepFrontTabsInSight(host: FacetHost<PiRoamPrincipal>): void {
	wrapComponent(host, openTabsPlugin.id("tab-row"), PaneTabBar, rowOver);
}

function rowOver(RoamsOwn: ComponentType<PaneTabBarProps>): ComponentType<PaneTabBarProps> {
	return function RowWithFrontInSight(props: PaneTabBarProps) {
		const row = useRef<HTMLElement>(null);
		const roamsRef = props.band.ref;
		const ref = useCallback(
			(element: HTMLElement | null) => {
				row.current = element;
				return roamsRef?.(element);
			},
			[roamsRef],
		);
		const front = props.tabs.find(({ active }) => active)?.pane;
		useLayoutEffect(() => {
			const element = row.current;
			if (element === null || front === undefined) return;
			const show = (): void => bringIntoSight(element);
			show();
			// The row and its list of tabs: a narrower panel, a tab that came or went, a name that was still loading.
			const resized = new ResizeObserver(show);
			resized.observe(element);
			const list = element.querySelector("[role=tablist]");
			if (list !== null) resized.observe(list);
			return () => resized.disconnect();
		}, [front]);
		return <RoamsOwn {...props} band={{ ...props.band, ref }} />;
	};
}

/** Scrolls `row` to its tab in front, as Roam's own menu does, clear of the edges where cut tabs fade out. */
function bringIntoSight(row: HTMLElement): void {
	const scroller = row.querySelector<HTMLElement>("[role=tablist]")?.parentElement;
	const tab = row.querySelector("[role=tab][aria-selected=true]")?.closest<HTMLElement>("[data-pane-tab]");
	if (!scroller || !tab) return;
	tab.style.scrollMarginInline = FADE;
	const fade = Number.parseFloat(getComputedStyle(tab).scrollMarginInlineStart) || 0;
	// In a row hardly wider than the tab the fades would lie over its title: it gets the row to itself.
	const isTight = tab.offsetWidth + 2 * fade > scroller.clientWidth;
	scroller.style.maskImage = isTight ? "none" : "";
	if (isTight) tab.style.scrollMarginInline = "";
	tab.scrollIntoView({ block: "nearest", inline: isTight ? "start" : "nearest" });
}

/** How wide Roam lets cut tabs fade out. */
const FADE = "var(--semantic-dimension-size-scroll-area-fade)";
