// The whole way in a real chat: a scripted agent opens, lists and closes tabs on a page a person is using.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, until } from "@earendil-works/pi-roam/v1";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { Browser, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { closes, lists, openRoam, opens, type Roam } from "./chat.ts";

const MESSAGE_BOX = "[data-composer-field] [contenteditable]";
/** The button of the card an agent's open leaves in the chat. */
const CARD_OPENS = "[data-things-shown-open]";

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

describe("closing what the agent opened", () => {
	it("GIVEN two tabs the agent opened WHEN it closes one THEN only the other is left, and the closed one can be opened again", async () => {
		const chat = await roam.chat([
			opens("Old bracket", "New bracket"),
			closes("Old bracket"),
			lists,
			opens("Old bracket"),
		]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("New bracket"));

		assert.deepEqual(await chat.next(), {
			closed: [{ id: "Old bracket", name: "Old bracket" }],
			kept: [],
			stillOpen: [{ id: "New bracket", name: "New bracket" }],
		});
		assert.deepEqual(await chat.next(), { tabs: [{ id: "New bracket", name: "New bracket", inFront: true }] });
		assert.equal(await tabCount("Old bracket"), 0);

		await chat.next();
		await page.wait(`${tabs("Old bracket")}.length === 1`);
	});

	it("GIVEN the agent's tab, looked at and there after a reload WHEN it is closed THEN it goes, and the chat is in front", async () => {
		const chat = await roam.chat([opens("Bracket"), closes("Bracket"), lists]);
		await chat.show();
		await chat.next();
		await pressTab("Bracket");
		await page.reload();
		await page.settled(chat.view("Bracket"));

		assert.deepEqual(await chat.next(), { closed: [{ id: "Bracket", name: "Bracket" }], kept: [], stillOpen: [] });
		assert.deepEqual(await chat.next(), { tabs: [] });
		await page.settled(MESSAGE_BOX);
	});

	it("GIVEN a phone with the agent's tab over the chat WHEN it is closed THEN the phone is back at the chat", async () => {
		const chat = await roam.chat([opens("Plate", "Bracket"), lists, closes("Bracket", "Plate")]);
		await chat.show(PHONE);
		await chat.next();
		await pressTab("Bracket");
		await page.settled(chat.view("Bracket"));

		assert.deepEqual(await chat.next(), {
			tabs: [
				{ id: "Plate", name: "Plate", inFront: false },
				{ id: "Bracket", name: "Bracket", inFront: true },
			],
		});
		assert.deepEqual(await chat.next(), {
			closed: [
				{ id: "Bracket", name: "Bracket" },
				{ id: "Plate", name: "Plate" },
			],
			kept: [],
			stillOpen: [],
		});
		await page.settled(MESSAGE_BOX);
	});
});

describe("what stays", () => {
	it("GIVEN a tab the person opened themselves, before a reload WHEN the agent closes it THEN it stays, and the agent is told why", async () => {
		const chat = await roam.chat([opens("Notes"), closes("Notes")]);
		await page.open("about:blank");
		await chat.next();
		await chat.show();
		await page.settled(CARD_OPENS);
		await page.click(CARD_OPENS);
		await page.settled(chat.view("Notes"));
		await page.reload();
		await page.settled(chat.view("Notes"));

		assert.deepEqual(await chat.next(), {
			closed: [],
			kept: [{ id: "Notes", name: "Notes", why: "The person opened it themselves." }],
			stillOpen: [{ id: "Notes", name: "Notes" }],
		});
		assert.equal(await tabCount("Notes"), 1);
	});

	it("GIVEN a tab the person opened on their phone WHEN the agent closes its own on the laptop THEN the phone keeps it, and the agent is told both", async () => {
		const chat = await roam.chat([opens("Bracket"), closes("Bracket")]);
		await chat.show();
		await chat.next();
		await page.wait(`${tabs("Bracket")}.length === 1`);
		const phone = await secondPage(chat.path);
		try {
			await phone.settled(CARD_OPENS);
			await phone.click(CARD_OPENS);
			await phone.settled(chat.view("Bracket"));

			assert.deepEqual(await chat.next(), {
				closed: [],
				kept: [
					{
						id: "Bracket",
						name: "Bracket",
						why: "The person opened it themselves. That is on one page; it closed on another.",
					},
				],
				stillOpen: [{ id: "Bracket", name: "Bracket" }],
			});
			assert.equal(await tabCount("Bracket"), 0);
			assert.equal(await phone.evaluate(`${tabs("Bracket")}.length`), 1);
		} finally {
			await phone.close();
		}
	});

	it("GIVEN the person is writing in the agent's tab WHEN it is closed THEN it stays until they are back at the message box", async () => {
		const chat = await roam.chat([opens("Draft"), closes("Draft"), closes("Draft")]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("Draft"));
		await page.click(`${chat.view("Draft")} [data-markdown-documents-edit]`);
		await page.wait(`Boolean(${editor})`);
		await page.evaluate(`${editor}.focus()`);
		await page.call("Input.insertText", { text: "Half a sen" });
		await page.wait(`${editor}.textContent === "Half a sen"`);

		assert.deepEqual(await chat.next(), {
			closed: [],
			kept: [{ id: "Draft", name: "Draft", why: "The person is writing in it." }],
			stillOpen: [{ id: "Draft", name: "Draft" }],
		});

		await page.click(MESSAGE_BOX);
		assert.deepEqual(await chat.next(), { closed: [{ id: "Draft", name: "Draft" }], kept: [], stillOpen: [] });
	});

	it("GIVEN a field in the agent's tab with text typed and not sent WHEN the person is at the message box THEN the tab stays", async () => {
		const chat = await roam.chat([opens("Form"), closes("Form"), closes("Form")]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("Form"));
		await page.evaluate(
			`document.querySelector(${JSON.stringify(chat.view("Form"))}).prepend(Object.assign(document.createElement("textarea"), { id: "form" }))`,
		);
		await page.type("#form", "Half a sen");
		await page.click(MESSAGE_BOX);

		assert.deepEqual(await chat.next(), {
			closed: [],
			kept: [{ id: "Form", name: "Form", why: "The person is writing in it." }],
			stillOpen: [{ id: "Form", name: "Form" }],
		});

		await page.evaluate(`document.querySelector("#form").value = ""`);
		assert.deepEqual(await chat.next(), { closed: [{ id: "Form", name: "Form" }], kept: [], stillOpen: [] });
	});
});

describe("a page that comes later", () => {
	it("GIVEN the person wrote and went on to another chat WHEN the agent lists and closes THEN it sees what was open, and it closes once they are back", async () => {
		const other = await roam.chat([]);
		const chat = await roam.chat([opens("Old", "New"), lists, closes("Old"), lists]);
		await chat.show();
		await chat.next();
		await page.wait(`${tabs("New")}.length === 1`);
		await page.click(`a[href*="${other.session}"]`);
		await page.wait(`!location.pathname.includes("${chat.session}")`);

		assert.deepEqual(await chat.next(), {
			tabs: [
				{ id: "Old", name: "Old", inFront: false },
				{ id: "New", name: "New", inFront: false },
			],
			note: "No page shows this chat now. This was open when one last did; what you close goes as soon as the person is back.",
		});
		assert.deepEqual(await chat.next(), {
			closed: [],
			closesLater: [{ id: "Old", name: "Old" }],
			kept: [],
			stillOpen: [{ id: "New", name: "New" }],
			note: "No page shows this chat now. What is in closesLater goes as soon as the person is back.",
		});

		await page.back();
		await page.wait(`location.pathname.includes("${chat.session}") && ${tabs("Old")}.length === 0`);
		assert.deepEqual(await chat.next(), { tabs: [{ id: "New", name: "New", inFront: true }] });
	});

	it("GIVEN a tab is to close once the person is back WHEN they opened it themselves THEN it stays", async () => {
		const chat = await roam.chat([opens("Notes"), closes("Notes"), lists]);
		await page.open("about:blank");
		await chat.next();
		await chat.show();
		await page.settled(CARD_OPENS);
		await page.click(CARD_OPENS);
		await page.settled(chat.view("Notes"));
		await page.open("about:blank");

		assert.deepEqual(await chat.next(), {
			closed: [],
			closesLater: [],
			kept: [{ id: "Notes", name: "Notes", why: "The person opened it themselves." }],
			stillOpen: [{ id: "Notes", name: "Notes" }],
			note: "No page shows this chat now.",
		});
	});

	it("GIVEN a page that shows the chat without this plugin's half WHEN the agent asks THEN it is told to have the page reloaded", async () => {
		const chat = await roam.chat([lists]);
		await page.open("about:blank");
		const { server, as } = roam.page;
		const oldPage = await server.client(as, context);

		const answer = await oldPage.root(async (ctx) => {
			await until((await ctx.get(SessionPresence, { session: chat.session })).count, (count) => count === 1, ctx);
			return chat.next();
		}, context);

		assert.deepEqual(answer, {
			tabs: [],
			note: "1 page shows this chat but can't list or close its tabs yet. Ask the person to reload the page.",
		});
	});

	it("GIVEN another tab dragged over the chat WHEN the agent lists and closes THEN it still can", async () => {
		const chat = await roam.chat([opens("Bracket", "Plate"), lists, closes("Bracket")]);
		await chat.show();
		await chat.next();
		await page.settled(chat.view("Plate"));
		const { x, y, width, height } = await page.box("[data-pane-tab=transcript]");
		for (const name of ["Bracket", "Plate"])
			await page.drag(`[data-pane-tab="thing:${chat.id(name)}"]`, x + width - 4, y + height / 2);
		await pressTab("Plate");
		await page.wait(`document.querySelector("[data-composer-field]") === null`);

		assert.deepEqual(await chat.next(), {
			tabs: [
				{ id: "Plate", name: "Plate", inFront: true },
				{ id: "Bracket", name: "Bracket", inFront: false },
			],
		});
		assert.deepEqual(await chat.next(), {
			closed: [{ id: "Bracket", name: "Bracket" }],
			kept: [],
			stillOpen: [{ id: "Plate", name: "Plate" }],
		});
		await page.wait(`${tabs("Bracket")}.length === 0`);
	});

	it("GIVEN the agent asked while no page showed the chat WHEN the person opens it and the agent asks again THEN it gets their tabs", async () => {
		const chat = await roam.chat([lists, opens("Bracket"), lists, closes("Bracket")]);
		await page.open("about:blank");
		await chat.next();
		await chat.show();
		await chat.next();
		await page.wait(`${tabs("Bracket")}.length === 1`);

		assert.deepEqual(await chat.next(), { tabs: [{ id: "Bracket", name: "Bracket", inFront: true }] });
		assert.deepEqual(await chat.next(), {
			closed: [{ id: "Bracket", name: "Bracket" }],
			kept: [],
			stillOpen: [],
		});
	});
});

describe("who gets the tools", () => {
	it("GIVEN a place where they are on WHEN its agent works THEN it is told when to use them", async () => {
		const chat = await roam.chat([opens("Bracket")]);
		await chat.next();

		assert.match(await chat.toldAgent(), /close what you opened and they no longer need/);
	});

	it("GIVEN any other place WHEN its agent works THEN it is told nothing and has no such tool", async () => {
		const chat = await roam.chat([lists], { toolsOn: false });

		assert.match(String(await chat.next()), /does not exist/);
		assert.doesNotMatch(await chat.toldAgent(), /close what you opened/);
	});
});

/** Where a document's text is edited, as an expression: Roam's editor draws in a shadow root. */
const editor = `document.querySelector("[data-text-editor]")?.shadowRoot?.querySelector("[contenteditable]")`;

/** The tabs named `name`, as an expression. A phone's tab says after its name that nobody has seen it yet. */
function tabs(name: string): string {
	return `[...document.querySelectorAll("[role=tab]")].filter((tab) => tab.textContent.split(",")[0].trim() === ${JSON.stringify(name)})`;
}

function tabCount(name: string): Promise<number> {
	return page.evaluate(`${tabs(name)}.length`);
}

async function pressTab(name: string): Promise<void> {
	await page.wait(`${tabs(name)}.length === 1`);
	await page.evaluate(`${tabs(name)}[0].setAttribute("data-test-press", "")`);
	await page.click("[data-test-press]");
}

/** The chat on the same person's phone, beside the page of the test. */
async function secondPage(path: string): Promise<Browser> {
	const token = await page.evaluate<string>(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
	const phone = await Browser.start();
	await phone.open(`${roam.page.origin}/_pi-roam/signed-in`);
	await phone.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
	await phone.size(PHONE);
	await phone.open(`${roam.page.origin}${path}`);
	await phone.settled("[data-composer-field]");
	return phone;
}
