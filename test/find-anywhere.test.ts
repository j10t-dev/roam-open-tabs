// Search finds what was made in any chat by its name, and opens it beside that chat.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { type Browser, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { arranges, type Chat, lists, openRoam, type Roam } from "./chat.ts";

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

describe("Search", () => {
	it("GIVEN a document made in another chat WHEN its name is typed THEN it is listed with that chat's name, and opens beside it", async () => {
		const made = await roam.chat([lists]);
		const other = await roam.chat([lists]);
		const document = await madeIn(made.session, "Cogwheel teeth");
		await other.show();

		await search("cogwheel tee");

		await page.wait(`${ROWS}.length === 1`);
		assert.equal(await page.evaluate(`${ROWS}[0].querySelector("[data-command-hint]").textContent`), "Bracket");
		await page.enter();
		await page.settled(view(document));
		assert.equal(await shownChat(), made.session);
	});

	it("GIVEN a page outside the chats, such as Home, WHEN a document is picked THEN it opens beside its chat there too", async () => {
		const made = await roam.chat([lists]);
		const document = await madeIn(made.session, "Spindle notes");
		await roam.page.open("/?app=pi.home.app");
		await page.settled("[data-home-app]");

		await search("spindle");
		await page.wait(`${ROWS}.length === 1`);
		await page.enter();

		await page.settled(view(document));
		assert.equal(await shownChat(), made.session);
	});

	it("GIVEN a phone WHEN a document of another chat is picked THEN it is what the screen shows", async () => {
		const made = await roam.chat([lists]);
		const other = await roam.chat([lists]);
		const document = await madeIn(made.session, "Axle drawing");
		await other.show(PHONE);

		await search("axle");
		await page.wait(`${ROWS}.length === 1`);
		await page.enter();

		await page.settled(view(document));
	});

	it("GIVEN a document that is open in a chat left at another WHEN an agent has put a third in front since, and the first is picked THEN it stays in front", async () => {
		const made = await roam.chat([arranges({ open: ["Guide"] })]);
		const other = await roam.chat([lists]);
		const document = await madeIn(made.session, "Flywheel chart");
		const last = await madeIn(made.session, "Sprocket chart");
		// Each from another chat: a chat's own things Search opens as pages of their own.
		for (const [words, each] of [
			["flywheel", document],
			["sprocket", last],
		] as const) {
			await other.show();
			await pick(words, each);
			await pause();
		}
		await other.show();
		await made.next();

		await pick("flywheel", document);

		await pause();
		await page.settled(view(document));
	});

	it("GIVEN a document of the chat that is open WHEN its name is typed THEN it is listed once", async () => {
		const chat = await roam.chat([lists]);
		await madeIn(chat.session, "Gear ratio");
		await chat.show();

		await search("gear ratio");

		await page.wait(`${ROWS}.length > 0`);
		await pause();
		assert.equal(await page.evaluate(`${ROWS}.length`), 1);
	});

	it("GIVEN more documents than one page of the list holds WHEN the oldest is looked for THEN it is found", async () => {
		const made = await roam.chat([lists]);
		const other = await roam.chat([lists]);
		await madeIn(made.session, "Oldest sketch");
		for (let number = 1; number <= 101; number++) await madeIn(made.session, `Filler ${number}`);
		await other.show();

		await search("oldest sketch");

		await page.wait(`${ROWS}.length === 1`);
	});

	it("GIVEN two documents of the same name WHEN it is typed THEN the newest comes first", async () => {
		const first = await roam.chat([lists]);
		const second = await roam.chat([lists]);
		const other = await roam.chat([lists]);
		await madeIn(first.session, "Look board");
		const newest = await madeIn(second.session, "Look board");
		await other.show();

		await search("look board");
		await page.wait(`${ROWS}.length === 2`);
		await page.enter();

		await page.settled(view(newest));
	});
});

/** The rows of Search that lead to a document. */
const ROWS = `[...document.querySelectorAll("[data-command-menu] [data-command-row]")].filter((row) => row.querySelector("[data-command-hint]"))`;

/** Picks the document that `words` find in Search. */
async function pick(words: string, document: ThingId): Promise<void> {
	await search(words);
	await page.wait(`document.querySelector("[data-command-menu] [data-command-row]") !== null`);
	await pause();
	await page.enter();
	await page.settled(view(document));
}

async function search(words: string): Promise<void> {
	const ctrlK = { key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 };
	await page.call("Input.dispatchKeyEvent", { type: "keyDown", ...ctrlK });
	await page.call("Input.dispatchKeyEvent", { type: "keyUp", ...ctrlK });
	await page.type("[data-command-menu] input", words);
}

async function madeIn(workspace: Chat["session"] | WorkspaceId, name: string): Promise<ThingId> {
	const by = { kind: "person", person: roam.page.as.person } as const;
	return roam.page.server.host.root(async (ctx) => {
		const made = await makeThing(await ctx.get(Things, {}), DocumentKind, { workspace, name, input: {}, by }, ctx);
		return made.thing;
	}, context);
}

const view = (document: ThingId) => `[data-coding-view="thing:${document}"]`;
const shownChat = () =>
	page.evaluate(`document.querySelector("[data-coding-session]").getAttribute("data-coding-session")`);
const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
