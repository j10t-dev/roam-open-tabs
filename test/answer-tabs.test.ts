// An agent that says nothing and calls nothing about tabs: what its answer names is there all the same.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { type Browser, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { arranges, type Chat, openRoam, type Roam, roamOpens, says, withdraws } from "./chat.ts";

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

describe("what an answer names", () => {
	it("GIVEN a board the agent worked on WHEN its answer names it THEN it is in front beside the chat, with a button under the answer", async () => {
		const chat = await roam.chat([says(["Look board"], "The Look board is ready: pick the three you love.")]);
		await chat.show();
		await chat.next();

		await page.settled(chat.view("Look board"));
		await page.settled(button("Look board"));
	});

	it("GIVEN the person is in another chat WHEN it is named THEN nothing changes there, and it is in front when they come", async () => {
		const other = await roam.chat([arranges({ open: ["Mine"] })]);
		const chat = await roam.chat([says(["Look board"], "The Look board is ready.")]);
		await other.show();
		await other.next();
		await page.settled(other.view("Mine"));
		const { urls } = await page.history();

		await chat.next();
		await pause();

		assert.deepEqual([await tabNames(), (await page.history()).urls], [["Mine"], urls]);
		await chat.show();
		await page.settled(chat.view("Look board"));
	});

	it("GIVEN a tab the person has gone to WHEN something else is named THEN theirs stays, and the button brings the new one", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide"] }), says(["Look board"], "The Look board is ready.")]);
		await chat.show();
		await chat.next();
		await pressTab(chat, "Guide");
		await page.click(MESSAGE_BOX);
		await pause();

		await chat.next();
		await page.wait(`${tabs("Look board")}.length === 1`);
		await pause();

		await page.settled(chat.view("Guide"));
		assert.equal(await page.evaluate(`${tabs("Look board")}[0].querySelector("[data-pane-unseen]") !== null`), true);
		await page.click(button("Look board"));
		await page.settled(chat.view("Look board"));
	});

	it("GIVEN a tab the person chose and left the chat WHEN something else is named THEN that is in front when they come back", async () => {
		const other = await roam.chat([arranges({ open: ["Mine"] })]);
		const chat = await roam.chat([arranges({ open: ["Guide"] }), says(["Look board"], "The Look board is ready.")]);
		await chat.show();
		await chat.next();
		await pressTab(chat, "Guide");
		await pause();
		await other.show();
		await page.settled(MESSAGE_BOX);
		await pause();

		await chat.next();
		await pause();

		await chat.show();
		await page.settled(chat.view("Look board"));
		assert.equal(await page.evaluate(`${tabs("Guide")}.length`), 1);
	});

	it("GIVEN five things WHEN they are named THEN the first three open, the first in front, and all have a button", async () => {
		const names = ["One fit", "Two fit", "Three fit", "Four fit", "Five fit"];
		const chat = await roam.chat([says(names, `Try ${names.join(", ")}.`)]);
		await chat.show();
		await chat.next();

		await page.settled(chat.view("One fit"));
		await page.wait(`${ALL_TABS}.length === 3`);
		assert.deepEqual((await tabNames()).sort(), ["One fit", "Three fit", "Two fit"]);
		for (const name of names) await page.settled(button(name));
	});

	it("GIVEN a tab they closed by hand WHEN it is named again THEN it stays closed, and the button opens it, after a reload too", async () => {
		const chat = await roam.chat([
			says(["Tracker"], "The Tracker is up to date."),
			says(["Tracker"], "Tracker updated."),
		]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("Tracker"));
		await page.click(`[data-pane-close="thing:${chat.id("Tracker")}"]`);
		await page.wait(`${ALL_TABS}.length === 0`);
		await pause();

		await chat.next();
		await pause();

		assert.deepEqual(await tabNames(), []);
		await page.reload();
		await page.settled(button("Tracker"));
		await page.click(button("Tracker"));
		await page.settled(chat.view("Tracker"));
	});

	it("GIVEN a question with a picture WHEN it is raised THEN the picture's thing is beside the chat", async () => {
		const chat = await roam.chat([
			{ does: "say", names: ["Dock sketch"], answers: ["I asked you."], asks: "Is this the dock you want?" },
		]);
		await chat.show();
		await chat.next();

		await page.settled(chat.view("Dock sketch"));
	});

	it("GIVEN a thing open beside another chat WHEN this one's answer names it THEN it opens here", async () => {
		const thread = await roam.chat([arranges({ open: ["Dock mock-up"] })]);
		const chat = await roam.chat([says([], "The thread is done: the Dock mock-up waits for your picks.")]);
		await thread.next();
		await page.open("about:blank");

		await chat.next();

		await chat.show();
		await page.wait(`${ALL_TABS}.join() === "Dock mock-up"`);
	});

	it("GIVEN a thing a person opened by hand beside another chat WHEN this one's answer names it THEN it opens here", async () => {
		const chat = await roam.chat([says([], "The Crankshaft chart is ready.")]);
		// Only to have the document: its agent is never spoken to.
		const made = await roam.chat([roamOpens("Crankshaft chart")]);
		await made.show();
		const piece = JSON.stringify(`/-/~thing/${made.id("Crankshaft chart")}`);
		await roam.page.open(await page.evaluate<string>(`location.pathname + ${piece} + location.search`));
		await page.settled(made.view("Crankshaft chart"));
		// It is told to the server a moment after it shows.
		await new Promise((resolve) => setTimeout(resolve, 500));

		await chat.show();
		await chat.next();

		await page.settled(made.view("Crankshaft chart"));
	});

	it("GIVEN a phone WHEN something is named THEN the chat stays, and the button shows it", async () => {
		const chat = await roam.chat([says(["Look board"], "The Look board is ready.")]);
		await chat.show(PHONE);
		await chat.next();
		await page.settled(MESSAGE_BOX);
		await page.click(button("Look board"));
		await page.settled(chat.view("Look board"));
	});
});

describe("once a question is over", () => {
	const ask = { does: "say", names: ["Look board"], answers: ["I asked you."], asks: "Which one?" } as const;

	it("GIVEN what it showed, in two chats WHEN nobody touched it THEN it goes from both, and nothing else does", async () => {
		const other = await roam.chat([arranges({ open: ["Guide"] }), says([], "The Look board waits for you.")]);
		const chat = await roam.chat([ask, withdraws]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("Look board"));
		await other.next();
		await other.next();

		await chat.next();

		await page.wait(`${ALL_TABS}.length === 0`);
		await other.show();
		await page.settled(other.view("Guide"));
		await pause();
		assert.deepEqual(await tabNames(), ["Guide"]);
	});

	it("GIVEN a question that is over WHEN an answer mentions what it showed THEN that stays closed, and opens once it is worked on", async () => {
		const chat = await roam.chat([
			ask,
			withdraws,
			says([], "You liked it, so the Look board stays open beside this chat.", "You liked the Look board."),
			says(["Look board"], "The Look board has a new row."),
		]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("Look board"));

		// The question's end wakes the agent by itself.
		await chat.next();
		await page.wait(`document.body.textContent.includes("You liked the Look board. Step 3")`);
		await pause();
		assert.deepEqual(await tabNames(), []);

		await chat.next();
		assert.match(chat.transcript(), /doesn't stand yet: it says that something is open/);
		await page.settled(chat.view("Look board"));
	});

	it("GIVEN what it showed WHEN the person went to it, or scrolled in it THEN it stays", async () => {
		for (const touch of [pressTab, scrollIn]) {
			const chat = await roam.chat([ask, withdraws]);
			await chat.show();
			await chat.next();
			await page.settled(chat.view("Look board"));
			await touch(chat, "Look board");
			await pause();

			await chat.next();
			await pause();

			assert.deepEqual(await tabNames(), ["Look board"], touch.name);
			await page.leave();
		}
	});
});

describe("what an answer claims", () => {
	it("GIVEN an answer that says something is open WHEN nothing is THEN the agent hears it before the answer stands", async () => {
		const chat = await roam.chat([
			says([], "All three parts are shown in the panel beside this chat.", "Nothing is open yet."),
		]);
		await chat.show();
		await chat.next();

		assert.match(chat.transcript(), /doesn't stand yet: it says that something is open/);
		assert.match(chat.transcript(), /Nothing is open yet\. Step 1 is done\./);
	});

	it("GIVEN a link to a thing that is gone WHEN the agent keeps to it THEN the person reads that it can't be opened", async () => {
		const gone = "01a2d234-bae7-733b-8f3e-691273ff2f24";
		const words = `See [the board](/w/x/t/${gone}).`;
		const chat = await roam.chat([says([], words, words)]);
		await chat.show();
		await chat.next();

		assert.match(chat.transcript(), /points the person to something that can't be opened/);
		await page.wait(
			`document.querySelector("[data-open-tabs-named]")?.textContent.includes("can’t be opened") === true`,
		);
	});

	it("GIVEN an ordinary answer WHEN it names nothing THEN it stands as it is, and nothing opens", async () => {
		const chat = await roam.chat([says(["Look board"], "The pull request is open. I changed two files.")]);
		await chat.show();
		await chat.next();
		await pause();

		assert.doesNotMatch(chat.transcript(), /doesn't stand yet/);
		assert.deepEqual(await tabNames(), []);
	});
});

const MESSAGE_BOX = "[data-composer-field] [contenteditable]";
const ALL_TABS = `[...document.querySelectorAll("[role=tab]")].map((tab) => tab.textContent.split(",")[0].trim()).filter((name) => name !== "Chat")`;

function tabs(name: string): string {
	return `[...document.querySelectorAll("[data-pane-tab]")].filter((tab) => tab.textContent.includes(${JSON.stringify(name)}))`;
}

function tabNames(): Promise<string[]> {
	return page.evaluate(ALL_TABS);
}

function button(name: string): string {
	return `[data-open-tabs-named] [aria-label^="${name}"]`;
}

/** Long enough for something to have opened by itself. */
function pause(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 1200));
}

async function pressTab(chat: Chat, name: string): Promise<void> {
	await page.settled(chat.view(name));
	await page.click(`[data-pane-tab="thing:${chat.id(name)}"] [role=tab]`);
}

async function scrollIn(chat: Chat, name: string): Promise<void> {
	const view = `document.querySelector(${JSON.stringify(chat.view(name))})`;
	await page.evaluate(
		`void ${view}.querySelector("*").dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 40 }))`,
	);
}
