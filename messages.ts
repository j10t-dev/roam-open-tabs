import { openTabsPlugin } from "./plugin.ts";

/** The texts people read in a place's Settings. */
export const messages = openTabsPlugin.messages({
	en: {
		title: "Open tabs",
		note: "Agents can see which tabs are open beside their own chat, and close the ones you no longer need. What you opened yourself stays.",
		hidden: "Disabled here: agents here and below can't see or close tabs.",
		list: "See which tabs are open",
		close: "Close tabs",
	},
});
