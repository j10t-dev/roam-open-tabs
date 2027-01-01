// What people had open before the plugin came stays open, on each of their devices, and so do Roam's own views.
import assert from "node:assert/strict";
import { it } from "node:test";
import { SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { Browser, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { arranges, openRoam, roamOpens } from "./chat.ts";

const SMALL = { width: 800, height: 700, phone: false };
const CARD_OPENS = "[data-things-shown-open]";

it("GIVEN a big and a small window with different tabs WHEN the plugin comes and the big one is opened later THEN both have all of them, one of Roam's own views too", async () => {
	const roam = await openRoam("the plugin comes while it runs", { without: true });
	const big = roam.page.browser;
	const small = await Browser.start();
	try {
		const chat = await roam.chat([roamOpens("Tracker"), arranges({ open: ["Guide"] })], { toolsOn: false });
		await big.open("about:blank");
		await chat.next();
		const token = await readToken(roam.page.open, big);
		await small.open(`${roam.page.origin}/_pi-roam/signed-in`);
		await small.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
		await small.size(SMALL);
		await small.open(`${roam.page.origin}${chat.path}`);
		await small.click(CARD_OPENS);
		await small.settled(chat.view("Tracker"));
		await chat.show(DESKTOP);
		await addRoamsOwn(big, "Changes");
		assert.deepEqual([await tabNames(small), await tabNames(big)], [["Tracker"], ["Changes"]]);

		await big.open("about:blank");
		await roam.install(chat);
		await small.wait(`${TAB_NAMES}.join() === "Tracker"`);
		// What the small window has is the chat's now.
		await new Promise((resolve) => setTimeout(resolve, 2000));
		await chat.show(DESKTOP);

		for (const window of [big, small])
			await window.wait(`${TAB_NAMES}.length === 2 && ${TAB_NAMES}.sort().join() === "Changes,Tracker"`);
		await big.reload();
		await big.wait(`${TAB_NAMES}.sort().join() === "Changes,Tracker"`);
	} finally {
		await small.close();
		await roam.close();
	}
});

/** The names of the tabs beside the chat, as an expression. */
const TAB_NAMES = `[...document.querySelectorAll("[role=tab]")].map((tab) => tab.textContent.split(",")[0].trim()).filter((name) => name !== "Chat")`;

function tabNames(window: Browser): Promise<string[]> {
	return window.evaluate(TAB_NAMES);
}

async function readToken(open: (path: string) => Promise<void>, browser: Browser): Promise<string> {
	await open("/_pi-roam/signed-in");
	return browser.evaluate(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
}

/** Opens one of Roam's own views from the chat's "+". */
async function addRoamsOwn(window: Browser, name: string): Promise<void> {
	await window.click("[data-pane-group-end] button");
	const item = `[...document.querySelectorAll("[role=menuitem], [role=option]")].find((each) => each.textContent.trim() === ${JSON.stringify(name)})`;
	await window.wait(`${item} !== undefined`);
	await window.evaluate(`${item}.click()`);
	await window.wait(`${TAB_NAMES}.includes(${JSON.stringify(name)})`);
}
