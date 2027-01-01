import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckIcon, plugin, type RouteShape, thingPage } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { ListKind, messages, PageView } from "./contract.ts";

const ROUTE: RouteShape<"list"> = {
	parse: (segments) => (segments.length === 0 ? { value: "list", inner: [] } : undefined),
	format: () => [],
};

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	thingPage(self, ListKind, {
		title: messages.message("title"),
		icon: CheckIcon,
		views: [
			{ id: PageView, title: messages.message("title"), area: "main", component: () => <p>The page.</p>, read: [] },
		],
	});
	self.contribute(SessionParts, [
		sidePart({
			token: plugin("j10t.your-move").sidePart<"list">("list-pane"),
			title: messages.message("title"),
			icon: CheckIcon,
			component: () => <p>The list.</p>,
			opens: "open",
			route: ROUTE,
			commands: ({ open }) => (
				<button data-your-move-chip="" onClick={() => open("list")} type="button">
					Your move
				</button>
			),
		}),
	]);
});
