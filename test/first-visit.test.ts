// What people had open before the plugin came stays open, on each of their devices, and so do Roam's own views.
import assert from "node:assert/strict";
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { Browser, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { arranges, lists, openRoam, roamOpens } from "./chat.ts";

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
		await pause();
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

it("GIVEN a plugin's own view in two windows WHEN that plugin is gone for a while and comes back THEN the tab is in both again", async () => {
	const roam = await openRoam("a plugin goes and comes while it runs");
	const big = roam.page.browser;
	const small = await Browser.start();
	try {
		const { server } = roam.page;
		const ownView = join(server.userRoot, "own-view");
		const comes = async (): Promise<void> => {
			await cp(fileURLToPath(new URL("./own-view", import.meta.url)), ownView, { recursive: true });
			await server.apply(context);
		};
		await comes();
		const chat = await roam.chat([arranges({ open: ["Guide"] }), lists]);
		await chat.show(DESKTOP);
		await chat.next();
		await addRoamsOwn(big, "To do");
		const token = await big.evaluate<string>(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
		await small.open(`${roam.page.origin}/_pi-roam/signed-in`);
		await small.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
		await small.size(SMALL);
		await small.open(`${roam.page.origin}${chat.path}`);
		const both = `${TAB_NAMES}.sort().join() === "Guide,To do"`;
		await small.wait(both);

		await rm(ownView, { recursive: true });
		await server.apply(context);
		for (const window of [big, small]) await window.wait(`${TAB_NAMES}.join() === "Guide"`);
		// Long enough for a page to have told that it was closed.
		await pause();
		await comes();

		for (const window of [big, small]) await window.wait(both);
		const { tabs } = (await chat.next()) as { tabs: readonly { name: string; openedBy: string }[] };
		assert.deepEqual(
			tabs.map(({ name, openedBy }) => [name, openedBy]),
			[
				["Guide", "agent"],
				["To do", "person"],
			],
		);
	} finally {
		await small.close();
		await roam.close();
	}
});

it("GIVEN an open chat with a tab WHEN this plugin is updated THEN its tabs are still followed", async () => {
	const roam = await openRoam("this plugin is updated while it runs", { without: true });
	const { browser, server } = roam.page;
	try {
		const chat = await roam.chat([arranges({ open: ["Guide"] }), arranges({ open: ["Plate"] })], { toolsOn: false });
		await roam.install(chat);
		await chat.show(DESKTOP);
		await chat.next();
		await browser.settled(chat.view("Guide"));

		const layout = join(server.userRoot, "open-tabs", "area-layout.tsx");
		const code = await readFile(layout, "utf8");
		await writeFile(layout, code.replace("return null;\n}", "return <i data-next-version hidden />;\n}"));
		await server.apply(context);
		await browser.wait("document.querySelector('[data-next-version]') !== null");
		await chat.next();
		await browser.settled(chat.view("Plate"));
	} finally {
		await roam.close();
	}
});

/** Long enough for a page to have told, or to have taken a new version. */
function pause(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 2000));
}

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
