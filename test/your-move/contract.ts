import { admin, editor, obj, plugin, viewer } from "@earendil-works/pi-roam/v1";

export const standIn = plugin("j10t.your-move");
export const messages = standIn.messages({ en: { title: "Your move", read: "Read" } });
export const PageView = standIn.view("page");

/** As the real one: a thing, one in a place, with the same name. */
export const ListKind = standIn.thing("list", {
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	state: {},
	methods: {},
	ticks: { read: { label: messages.message("read"), gives: [], atLeast: viewer } },
	input: obj({}),
});
