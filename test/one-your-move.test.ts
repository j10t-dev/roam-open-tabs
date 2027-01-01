// Your move is a tab once, whichever way it is opened.
import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { arranges, type Chat, lists, openRoam, type Roam, roamOpens } from "./chat.ts";
import { ListKind } from "./your-move/contract.ts";

const TAB = `side:j10t.your-move.list-pane`;
const ROW = `[...document.querySelectorAll("[data-pane-tab]")].map((tab) => tab.getAttribute("data-pane-tab")).filter((id) => id !== "transcript")`;

let roam: Roam;
let list: string;
before(async () => {
	roam = await openRoam("another plugin is there too");
	const { server } = roam.page;
	const standIn = fileURLToPath(new URL("./your-move", import.meta.url));
	await cp(standIn, join(server.userRoot, "your-move"), { recursive: true });
	await server.apply(context);
	list = await makeList();
});
after(() => roam?.close());

it("GIVEN its list beside the chat WHEN an agent opens it by its id, in either way THEN that one comes forward", async () => {
	const { browser } = roam.page;
	for (const opens of [roamOpens, (name: string) => arranges({ open: [name] })]) {
		const chat = await roam.chat([arranges({ open: ["Guide"] }), opens("LIST"), lists], {
			ids: { LIST: list },
		});
		await chat.show();
		await browser.click("[data-your-move-chip]");
		await browser.wait(`${ROW}.join() === ${JSON.stringify(TAB)}`);
		await chat.next();
		await browser.settled(chat.view("Guide"));

		await chat.next();

		await browser.settled(`[data-coding-view="${TAB}"]`);
		await onlyTheList(chat);
		const { tabs } = (await chat.next()) as { tabs: readonly { name: string }[] };
		assert.deepEqual(tabs.map(({ name }) => name).sort(), ["Guide", "Your move"]);
	}
});

it("GIVEN nobody there WHEN an agent opens it by its id THEN they find its list", async () => {
	const chat = await roam.chat([roamOpens("LIST")], { ids: { LIST: list } });
	await roam.page.browser.open("about:blank");
	await chat.next();
	await chat.show();
	await roam.page.browser.wait(`${ROW}.join() === ${JSON.stringify(TAB)}`);
});

it("GIVEN another Your move than the chat's WHEN both are opened THEN that one keeps its page", async () => {
	const chat = await roam.chat([roamOpens("ONE", "OTHER")], { ids: { ONE: list, OTHER: await makeList() } });
	await roam.page.browser.open("about:blank");
	await chat.next();
	await chat.show();
	await roam.page.browser.wait(`${ROW}.length === 2`);
	const [page, beside] = (await roam.page.browser.evaluate<string[]>(ROW)).sort().reverse();
	assert.equal(beside, TAB);
	assert.ok([chat.id("ONE"), chat.id("OTHER")].some((id) => page === `thing:${id}`));
});

async function onlyTheList(chat: Chat): Promise<void> {
	const wanted = JSON.stringify([`thing:${chat.id("Guide")}`, TAB].sort().join());
	await roam.page.browser.wait(`${ROW}.sort().join() === ${wanted}`);
	await new Promise((resolve) => setTimeout(resolve, 1500));
	assert.equal(await roam.page.browser.evaluate(`${ROW}.sort().join() === ${wanted}`), true);
}

async function makeList(): Promise<string> {
	return roam.page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: roam.page.as.person } as const;
		const workspace = await things.pi({}, ctx);
		return (await makeThing(things, ListKind, { workspace, name: "Your move", input: {}, by }, ctx)).thing;
	}, context);
}
