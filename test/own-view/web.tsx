import { defineFacet, plugin, Translations } from "@earendil-works/pi-roam/v1";
import { CheckIcon, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";

const messages = plugin("acme.own-view").messages({ en: { title: "To do" } });

/** A view a person opens from a chat's "+". */
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [
		sidePart({
			token: webPlugin("acme.own-view").sidePart<undefined>("list"),
			title: messages.message("title"),
			icon: CheckIcon,
			component: () => <p data-own-view="">Nothing to do.</p>,
		}),
	]);
});
