import { openTabsPlugin } from "./plugin.ts";

/** The texts people read in a place's Settings. */
export const messages = openTabsPlugin.messages({
	en: {
		title: "Open tabs",
		note: "Agents can see and arrange the tabs beside their own chat, also while you are elsewhere. What you opened yourself stays.",
		hidden: "Disabled here: agents here and below can't see or arrange tabs.",
		list: "See which tabs are open",
		close: "Open and close tabs, and bring them to the front",
	},
});
