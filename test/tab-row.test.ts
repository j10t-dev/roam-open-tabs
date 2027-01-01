// The tab in front can be read in its row, however narrow the panel is and however it got there.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import type { Browser } from "@earendil-works/pi-roam/v1/testing";
import { arranges, type Chat, openRoam, type Roam, says } from "./chat.ts";

/** j10t's window. */
const WIDE = { width: 2036, height: 1022, phone: false };
const FOUR = ["One list: now and then", "Inspiration board", "Dispenser lessons learned", "Your list of everything"];
const LAST = FOUR[3]!;

let roam: Roam;
let page: Browser;
before(async () => {
	roam = await openRoam();
	page = roam.page.browser;
});
after(() => roam?.close());
afterEach(async () => {
	await page.leave();
	assert.deepEqual(page.errors.splice(0), []);
});

describe("the title of the tab in front", () => {
	it("GIVEN a narrow panel full of tabs WHEN an agent puts one in front THEN its title is in sight, first and last alike", async () => {
		const chat = await roam.chat([
			arranges({ open: FOUR }),
			arranges({ front: FOUR[0]! }),
			arranges({ front: LAST }),
		]);
		await chat.show(WIDE);
		await chat.next();
		await seen(chat, LAST);
		await chat.next();
		await seen(chat, FOUR[0]!);
		await chat.next();
		await seen(chat, LAST);
	});

	it("GIVEN an arrangement from before WHEN the page loads THEN it is in sight", async () => {
		const chat = await roam.chat([arranges({ open: FOUR })]);
		await page.open("about:blank");
		await chat.next();
		await chat.show(WIDE);
		await seen(chat, LAST);
		await page.reload();
		await seen(chat, LAST);
	});

	it("GIVEN it is in sight WHEN the window gets narrower THEN it still is", async () => {
		const chat = await roam.chat([arranges({ open: FOUR, front: FOUR[2]! })]);
		await chat.show({ ...WIDE, width: 3000 });
		await chat.next();
		await seen(chat, FOUR[2]!);
		await page.size({ ...WIDE, width: 1200 });
		await seen(chat, FOUR[2]!);
	});

	it("GIVEN a tab the person chose WHEN another opens beside it THEN theirs is in sight", async () => {
		const chat = await roam.chat([arranges({ open: FOUR.slice(0, 3) }), says([LAST], `${LAST} is ready.`)]);
		await chat.show(WIDE);
		await chat.next();
		await page.settled(chat.view(FOUR[2]!));
		await page.click(`${tab(chat, FOUR[2]!)} [role=tab]`);
		await chat.next();
		await page.wait(`document.querySelector(${JSON.stringify(tab(chat, LAST))}) !== null`);
		await seen(chat, FOUR[2]!);
	});
});

function tab(chat: Chat, name: string): string {
	return `[data-pane-tab="thing:${chat.id(name)}"]`;
}

/** Waits until `name` is in front and its title lies whole within what can be seen of its row, and stays there. */
async function seen(chat: Chat, name: string): Promise<void> {
	await page.settled(chat.view(name));
	const isInSight = `(() => {
		const title = document.querySelector(${JSON.stringify(`${tab(chat, name)} [data-pane-title]`)});
		if (title?.textContent !== ${JSON.stringify(name)}) return false;
		const [shown, row] = [title, title.closest("[role=tablist]").parentElement].map((each) => each.getBoundingClientRect());
		return shown.left >= row.left && shown.right <= row.right;
	})()`;
	await page.wait(isInSight);
	await new Promise((resolve) => setTimeout(resolve, 400));
	assert.equal(await page.evaluate(isInSight), true);
}
