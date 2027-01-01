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

		assert.deepEqual(listResult({ pages: [laptop, phone], silent: 0, notLoaded: 0 }), {
			tabs: [
				{ id: "bracket", name: "Bracket", inFront: true },
				{ id: "notes", name: "Notes", inFront: true, stays: "The person opened it themselves." },
			],
		});
	});

	it("GIVEN no page shows the chat WHEN it is listed THEN the agent is told so", () => {
		const { tabs, note } = listResult({ pages: [], silent: 0, notLoaded: 0 });

		assert.deepEqual(tabs, []);
		assert.match(note ?? "", /^No page shows this chat now/);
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

		assert.deepEqual(closeResult(["bracket"], { pages: [[BRACKET], [phone]], silent: 0, notLoaded: 0 }), {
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

	it("GIVEN no page shows the chat WHEN tabs are closed THEN nothing is claimed to be closed", () => {
		const { closed, kept, note } = closeResult(["bracket"], { pages: [], silent: 0, notLoaded: 0 });

		assert.deepEqual(
			{ closed, kept },
			{ closed: [], kept: [{ id: "bracket", why: "No page shows this chat now." }] },
		);
		assert.match(note ?? "", /^No page shows this chat now/);
	});

	it("GIVEN a page is open without the plugin's half WHEN tabs are closed THEN the agent is told to have it reloaded, not that nobody is there", () => {
		assert.deepEqual(closeResult(["bracket"], { pages: [], silent: 0, notLoaded: 1 }), {
			closed: [],
			kept: [{ id: "bracket", why: "The page that shows this chat has to be reloaded first." }],
			stillOpen: [],
			note: "1 page shows this chat but can't list or close its tabs yet. Ask the person to reload the page.",
		});
	});

	it("GIVEN a page that doesn't answer WHEN another does THEN the agent is told one didn't", () => {
		assert.match(
			closeResult(["bracket"], { pages: [[BRACKET]], silent: 1, notLoaded: 0 }).note ?? "",
			/didn't answer/,
		);
	});
});
