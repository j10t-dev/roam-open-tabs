// The whole way in real chats: what a scripted agent arranges, what a person finds on the page and does there.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, until } from "@earendil-works/pi-roam/v1";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { Browser, DESKTOP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { arranges, type Chat, lists, openRoam, type Roam, roamOpens } from "./chat.ts";

const MESSAGE_BOX = "[data-composer-field] [contenteditable]";
/** The button of the card an agent's open leaves in the chat. */
const CARD_OPENS = "[data-things-shown-open]";

type Answer = {
	readonly tabs: readonly { readonly name: string; readonly inFront: boolean; readonly openedBy: string }[];
	readonly kept: readonly { readonly name: string; readonly why: string }[];
	readonly say: string;
};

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

describe("while nobody has the chat open", () => {
	it("GIVEN a chat never shown WHEN the agent arranges it THEN it says so, and the person finds it like that", async () => {
		const chat = await roam.chat([arranges({ open: ["Plate", "Guide", "Notes"], front: "Guide" })]);
		await goAway();

		const answer = await next(chat);

		assert.deepEqual(namesOf(answer), ["Plate", "Guide", "Notes"]);
		assert.match(answer.say, /^Nobody has this chat open now\. "Guide" will be in front when they open it;/);
		await chat.show();
		await inFront(chat, "Guide");
		assert.deepEqual((await tabNames()).sort(), ["Guide", "Notes", "Plate"]);
	});

	it("GIVEN an agent that sends empty lists WHEN it arranges THEN they are nothing to do", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide"], close: [] }), arranges({ open: [], close: [] })]);
		await goAway();

		assert.deepEqual(namesOf(await next(chat)), ["Guide"]);
		const answer = await next(chat);

		assert.deepEqual({ tabs: namesOf(answer), kept: answer.kept }, { tabs: ["Guide"], kept: [] });
	});

	it("GIVEN an agent that knows only Roam's own open WHEN it opens a thing THEN it is told the truth, and the person finds it in front", async () => {
		const chat = await roam.chat([roamOpens("Plate"), roamOpens("Guide", "Plate")]);
		await chat.show();
		await next(chat);
		await inFront(chat, "Plate");
		await goAway();

		const answer = await next(chat);

		assert.match(answer.say, /^Nobody has this chat open now\. "Plate" will be in front/);
		await chat.show();
		await inFront(chat, "Plate");
		assert.deepEqual((await tabNames()).sort(), ["Guide", "Plate"]);
	});

	it("GIVEN tabs from before WHEN the agent closes one THEN it is gone when the person comes back to the chat", async () => {
		const other = await roam.chat([]);
		const chat = await roam.chat([arranges({ open: ["Old", "New"] }), arranges({ close: ["Old"] })]);
		await chat.show();
		await next(chat);
		await inFront(chat, "New");
		await page.click(`a[href*="${other.session}"]`);
		await page.wait(`!location.pathname.includes("${chat.session}")`);

		assert.match((await next(chat)).say, /Gone when they open it: "Old"\.$/);

		await page.back();
		await page.wait(`location.pathname.includes("${chat.session}") && ${tabs("Old")}.length === 0`);
		await inFront(chat, "New");
	});

	it("GIVEN Roam was restarted since WHEN the person opens the chat THEN it is as it was arranged", async () => {
		const own = await openRoam("it restarts Roam");
		try {
			const chat = await own.chat([arranges({ open: ["Plate", "Guide"], front: "Plate" })]);
			await next(chat);
			const open = await own.restart();
			await open(chat.path);
			await own.page.browser.settled(chat.view("Plate"));
			assert.deepEqual((await tabNames(own.page.browser)).sort(), ["Guide", "Plate"]);
		} finally {
			await own.close();
		}
	});
});

describe("while the chat is open", () => {
	it("GIVEN a tab behind another and a message half written WHEN the agent puts it in front THEN it is, and the cursor stays", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide", "Plate"] }), arranges({ front: "Guide" })]);
		await chat.show();
		await next(chat);
		await inFront(chat, "Plate");
		await page.type(MESSAGE_BOX, "Half a ");
		const { urls } = await page.history();

		const answer = await next(chat);

		assert.equal(answer.say, '"Guide" is in front on the page they have open now.');
		await inFront(chat, "Guide");
		await page.call("Input.insertText", { text: "sentence" });
		assert.match(await page.text(MESSAGE_BOX), /Half a sentence/);
		assert.deepEqual((await page.history()).urls, urls);
	});

	it("GIVEN Roam's own open of a tab behind another WHEN it answers THEN the tab is really in front", async () => {
		const chat = await roam.chat([roamOpens("Guide", "Plate"), roamOpens("Guide")]);
		await chat.show();
		await next(chat);
		await inFront(chat, "Plate");

		assert.equal((await next(chat)).say, '"Guide" is in front on the page they have open now.');
		await inFront(chat, "Guide");
	});

	it("GIVEN the person is reading another tab WHEN the agent puts one in front THEN it is", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide", "Plate"] }), arranges({ front: "Guide" })]);
		await chat.show();
		await next(chat);
		await pressTab("Plate");

		assert.equal((await next(chat)).say, '"Guide" is in front on the page they have open now.');
		await inFront(chat, "Guide");
	});

	it("GIVEN the person is writing in a tab WHEN the agent closes it and opens another THEN both wait, and it says so", async () => {
		const chat = await roam.chat([
			arranges({ open: ["Draft"] }),
			arranges({ open: ["Guide"], close: ["Draft"] }),
			lists,
		]);
		await chat.show();
		await next(chat);
		await writeIn(chat, "Draft", "Half a sen");

		const answer = await next(chat);

		assert.deepEqual(answer.kept, [{ id: "Draft", name: "Draft", why: "The person is writing in it." }]);
		assert.match(answer.say, /^"Guide" is open but not in front: they are writing in "Draft"\./);
		await inFront(chat, "Draft");
		await page.call("Input.insertText", { text: "tence" });
		await page.wait(`${editor}.textContent === "Half a sentence"`);
		assert.deepEqual(namesOf(await next(chat)).sort(), ["Draft", "Guide"]);
	});

	it("GIVEN something typed and not sent in a tab WHEN the agent opens another THEN it comes once that is sent", async () => {
		const chat = await roam.chat([arranges({ open: ["Form"] }), arranges({ open: ["Guide"] })]);
		await chat.show();
		await next(chat);
		await page.settled(chat.view("Form"));
		await page.evaluate(
			`document.querySelector(${JSON.stringify(chat.view("Form"))}).prepend(Object.assign(document.createElement("textarea"), { id: "form" }))`,
		);
		await page.type("#form", "Half a sen");
		await page.click(MESSAGE_BOX);

		assert.equal((await next(chat)).say, '"Guide" comes to the front once they have finished writing in "Form".');
		await inFront(chat, "Form");

		await page.evaluate(`document.querySelector("#form").value = ""`);
		await inFront(chat, "Guide");
	});

	it("GIVEN a box ticked in a tab WHEN the agent opens another THEN that is in front: nobody is writing", async () => {
		const chat = await roam.chat([arranges({ open: ["Form"] }), arranges({ open: ["Guide"] })]);
		await chat.show();
		await next(chat);
		await page.settled(chat.view("Form"));
		await page.evaluate(
			`document.querySelector(${JSON.stringify(chat.view("Form"))}).prepend(Object.assign(document.createElement("input"), { id: "viewed", type: "checkbox" }))`,
		);
		await page.click("#viewed");
		await page.click(MESSAGE_BOX);

		assert.equal((await next(chat)).say, '"Guide" is in front on the page they have open now.');
	});

	it("GIVEN a laptop and a phone WHEN the agent arranges THEN both follow, and on the phone the chat stays", async () => {
		const chat = await roam.chat([
			arranges({ open: ["Guide", "Plate"] }),
			arranges({ front: "Guide", close: ["Plate"] }),
		]);
		await chat.show();
		const phone = await secondPage(chat.path);
		try {
			const answer = await next(chat);
			assert.match(
				answer.say,
				/^"Plate" is in front on the computer\. On the phone the chat stays in front: "Plate" is one tap away/,
			);
			await phone.wait(`${tabs("Plate")}.length === 1 && ${tabs("Guide")}.length === 1`);

			await next(chat);
			await inFront(chat, "Guide");
			await phone.wait(`${tabs("Plate")}.length === 0`);
			await phone.settled(MESSAGE_BOX);
		} finally {
			await phone.close();
		}
	});

	it("GIVEN another tab dragged over the chat WHEN the agent closes one THEN it goes", async () => {
		const chat = await roam.chat([arranges({ open: ["Bracket", "Plate"] }), arranges({ close: ["Bracket"] })]);
		await chat.show();
		await next(chat);
		await inFront(chat, "Plate");
		const { x, y, width, height } = await page.box("[data-pane-tab=transcript]");
		for (const name of ["Bracket", "Plate"])
			await page.drag(`[data-pane-tab="thing:${chat.id(name)}"]`, x + width - 4, y + height / 2);
		await pressTab("Plate");
		await page.wait(`document.querySelector("[data-composer-field]") === null`);

		assert.equal((await next(chat)).say, '"Plate" is in front on the page they have open now. Closed: "Bracket".');
		await page.wait(`${tabs("Bracket")}.length === 0`);
	});

	it("GIVEN a page without this plugin's half WHEN the agent asks THEN it is told to have it reloaded", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide"] })]);
		await goAway();
		const { server, as } = roam.page;
		const answer = await (await server.client(as, context)).root(async (ctx) => {
			await until((await ctx.get(SessionPresence, { session: chat.session })).count, (count) => count === 1, ctx);
			return next(chat);
		}, context);

		assert.match(answer.say, /^A page with this chat has to be reloaded before it follows\./);
	});
});

describe("what the person does by hand", () => {
	it("GIVEN a tab they opened WHEN the agent closes it THEN it stays, on the next page too", async () => {
		const chat = await roam.chat([
			roamOpens("Notes"),
			arranges({ close: ["Notes"] }),
			arranges({ close: ["Notes"] }),
		]);
		await goAway();
		await next(chat);
		await chat.show();
		await inFront(chat, "Notes");
		await next(chat);
		await page.wait(`${tabs("Notes")}.length === 0`);

		await page.click(CARD_OPENS);
		await inFront(chat, "Notes");
		await page.reload();
		await inFront(chat, "Notes");

		assert.deepEqual((await next(chat)).kept, [
			{ id: "Notes", name: "Notes", why: "The person opened it themselves." },
		]);
		await inFront(chat, "Notes");
	});

	it("GIVEN a tab they closed and one they put in front WHEN they open the chat elsewhere THEN it is the same there", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide", "Plate", "Old"] }), lists]);
		await chat.show();
		await next(chat);
		await inFront(chat, "Old");
		await page.click(`[data-pane-close="thing:${chat.id("Old")}"]`);
		await pressTab("Guide");
		await inFront(chat, "Guide");
		await page.click(MESSAGE_BOX);
		await page.wait(`${tabs("Old")}.length === 0`);

		const laptop = await secondPage(chat.path, DESKTOP);
		try {
			await laptop.settled(chat.view("Guide"));
			assert.deepEqual((await tabNames(laptop)).sort(), ["Guide", "Plate"]);
		} finally {
			await laptop.close();
		}
		assert.deepEqual(namesOf(await next(chat)), ["Guide", "Plate"]);
	});

	it("GIVEN the agent's arrangement WHEN the page is reloaded THEN it is the same", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide", "Plate"], front: "Guide" })]);
		await chat.show();
		await next(chat);
		await inFront(chat, "Guide");
		await page.reload();
		await inFront(chat, "Guide");
		assert.deepEqual((await tabNames()).sort(), ["Guide", "Plate"]);
	});

	it("GIVEN a phone WHEN they open the chat THEN the chat is in front and the tabs are one tap away", async () => {
		const chat = await roam.chat([arranges({ open: ["Guide", "Plate"] })]);
		await goAway();
		await next(chat);
		await chat.show(PHONE);
		await page.wait(`${tabs("Plate")}.length === 1 && ${tabs("Guide")}.length === 1`);
		await page.settled(MESSAGE_BOX);
		await pressTab("Plate");
		await page.settled(chat.view("Plate"));
	});
});

describe("who gets the tools", () => {
	it("GIVEN a place that lets nothing in from above WHEN the tools are switched on in it THEN all of it works there", async () => {
		const chat = await roam.chat(
			[arranges({ open: ["Guide", "Plate"], front: "Guide" }), arranges({ close: ["Plate"] })],
			{
				alone: true,
			},
		);
		await goAway();
		assert.match((await next(chat)).say, /^Nobody has this chat open now/);
		await chat.show();
		await inFront(chat, "Guide");
		assert.equal((await next(chat)).say, '"Guide" is in front on the page they have open now. Closed: "Plate".');
		assert.match(await chat.toldAgent(), /only as the answer's `say` puts it/);
	});

	it("GIVEN any other place WHEN its agent works THEN it is told nothing and has no such tool", async () => {
		const chat = await roam.chat([lists], { toolsOn: false });

		assert.match(String(await chat.next()), /does not exist/);
		assert.doesNotMatch(await chat.toldAgent(), /belong to the chat/);
	});
});

/** Where a document's text is edited, as an expression: Roam's editor draws in a shadow root. */
const editor = `document.querySelector("[data-text-editor]")?.shadowRoot?.querySelector("[contenteditable]")`;

async function writeIn(chat: Chat, name: string, text: string): Promise<void> {
	await page.settled(chat.view(name));
	await page.click(`${chat.view(name)} [data-markdown-documents-edit]`);
	await page.wait(`Boolean(${editor})`);
	const { x, y } = await page.box("[data-text-editor]");
	for (const type of ["mousePressed", "mouseReleased"])
		await page.call("Input.dispatchMouseEvent", { type, x: x + 40, y: y + 14, button: "left", clickCount: 1 });
	await page.call("Input.insertText", { text });
	await page.wait(`${editor}.textContent === ${JSON.stringify(text)}`);
}

async function next(chat: Chat): Promise<Answer> {
	return (await chat.next()) as Answer;
}

function namesOf({ tabs }: Answer): string[] {
	return tabs.map(({ name }) => name);
}

/** Leaves every chat. */
async function goAway(): Promise<void> {
	await page.open("about:blank");
}

async function inFront(chat: Chat, name: string): Promise<void> {
	await page.settled(chat.view(name));
}

/** The tabs named `name`, as an expression. A phone's tab says after its name that nobody has seen it yet. */
function tabs(name: string): string {
	return `[...document.querySelectorAll("[role=tab]")].filter((tab) => tab.textContent.split(",")[0].trim() === ${JSON.stringify(name)})`;
}

function tabNames(browser = page): Promise<string[]> {
	return browser.evaluate(
		`[...document.querySelectorAll("[role=tab]")].map((tab) => tab.textContent.split(",")[0].trim()).filter((name) => name !== "Chat")`,
	);
}

async function pressTab(name: string): Promise<void> {
	await page.wait(`${tabs(name)}.length === 1`);
	await page.evaluate(`${tabs(name)}[0].setAttribute("data-test-press", "")`);
	await page.click("[data-test-press]");
	await page.evaluate(`document.querySelector("[data-test-press]")?.removeAttribute("data-test-press")`);
}

/** The chat on the same person's other device, beside the page of the test. */
async function secondPage(path: string, size: typeof PHONE = PHONE): Promise<Browser> {
	const token = await page.evaluate<string>(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
	const other = await Browser.start();
	await other.open(`${roam.page.origin}/_pi-roam/signed-in`);
	await other.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
	await other.size(size);
	await other.open(`${roam.page.origin}${path}`);
	await other.settled("[data-composer-field]");
	return other;
}
