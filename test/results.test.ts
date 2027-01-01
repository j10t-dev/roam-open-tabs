// What the agent is told, from what each page answered.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PageTab } from "../contract.ts";
import { closeResult, listResult } from "../results.ts";

const BRACKET: PageTab = { id: "bracket", name: "Bracket", inFront: false };
const NOTES: PageTab = { id: "notes", name: "Notes", inFront: true, stays: "opened-by-person" };

describe("listing what is open", () => {
	it("GIVEN a laptop and a phone WHEN a tab is in front on one of them THEN it is listed once, in front", () => {
		const laptop = [BRACKET, NOTES];
		const phone = [{ ...BRACKET, inFront: true }];

		assert.deepEqual(listResult({ pages: [laptop, phone], silent: 0, notLoaded: 0, last: null }), {
			tabs: [
				{ id: "bracket", name: "Bracket", inFront: true },
				{ id: "notes", name: "Notes", inFront: true, stays: "The person opened it themselves." },
			],
		});
	});

	it("GIVEN no page shows the chat, nor did since Roam started WHEN it is listed THEN the agent is told that what is open isn't known", () => {
		assert.deepEqual(listResult({ pages: [], silent: 0, notLoaded: 0, last: null }), {
			tabs: [],
			note: "No page shows this chat now, and what is open beside it isn't known. You can close tabs by their ids: they go as soon as the person is back.",
		});
	});
});

describe("closing tabs", () => {
	it("GIVEN tabs that may close, stay and aren't open WHEN they are asked for THEN each is told apart, and what is still open", () => {
		const draft: PageTab = { id: "draft", name: "Draft", inFront: true, stays: "being-written-in" };
		const plate: PageTab = { id: "plate", name: "Plate", inFront: false };

		assert.deepEqual(
			closeResult(["bracket", "notes", "draft", "gone"], {
				pages: [[BRACKET, NOTES, draft, plate]],
				silent: 0,
				notLoaded: 0,
				last: null,
			}),
			{
				closed: [{ id: "bracket", name: "Bracket" }],
				kept: [
					{ id: "notes", name: "Notes", why: "The person opened it themselves." },
					{ id: "draft", name: "Draft", why: "The person is writing in it." },
					{ id: "gone", why: "It isn't open." },
				],
				stillOpen: [
					{ id: "notes", name: "Notes" },
					{ id: "draft", name: "Draft" },
					{ id: "plate", name: "Plate" },
				],
			},
		);
	});

	it("GIVEN a tab the person opened on their phone WHEN it is closed on the laptop THEN it counts as kept, and says both", () => {
		const phone = { ...BRACKET, stays: "opened-by-person" as const };

		assert.deepEqual(closeResult(["bracket"], { pages: [[BRACKET], [phone]], silent: 0, notLoaded: 0, last: null }), {
			closed: [],
			kept: [
				{
					id: "bracket",
					name: "Bracket",
					why: "The person opened it themselves. That is on one page; it closed on another.",
				},
			],
			stillOpen: [{ id: "bracket", name: "Bracket" }],
		});
	});

	it("GIVEN no page shows the chat WHEN tabs are closed THEN they close later, and nothing is claimed to be closed", () => {
		assert.deepEqual(closeResult(["bracket"], { pages: [], silent: 0, notLoaded: 0, last: null }), {
			closed: [],
			closesLater: [{ id: "bracket" }],
			kept: [],
			stillOpen: [],
			note: "No page shows this chat now. What is in closesLater goes as soon as the person is back.",
		});
	});

	it("GIVEN a page is open without the plugin's half WHEN tabs are closed THEN the agent is told to have it reloaded, and they close then", () => {
		assert.deepEqual(closeResult(["bracket"], { pages: [], silent: 0, notLoaded: 1, last: null }), {
			closed: [],
			closesLater: [{ id: "bracket" }],
			kept: [],
			stillOpen: [],
			note: "1 page shows this chat but can't list or close its tabs yet. Ask the person to reload the page. What is in closesLater goes then.",
		});
	});

	it("GIVEN a page that doesn't answer WHEN another does THEN the agent is told one didn't", () => {
		assert.match(
			closeResult(["bracket"], { pages: [[BRACKET]], silent: 1, notLoaded: 0, last: null }).note ?? "",
			/didn't answer/,
		);
	});
});
