// What an answer names, by sure signs only: a thing nobody spoke of must never open.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Nameable, namedIn, saysItIsOpen } from "../named.ts";

const BOARD = { id: "01a2d234-bae7-733b-8f3e-691273ff2f24", name: "Look board", known: "used" } as const;
const NOTES = { id: "01a2d234-bae7-733b-8f3e-000000000001", name: "Notes", known: "here" } as const;
const V1 = { id: "01a2d234-bae7-733b-8f3e-000000000002", name: "Bracket", known: "used" } as const;
const V2 = { id: "01a2d234-bae7-733b-8f3e-000000000003", name: "Bracket v2", known: "used" } as const;
const FAR = { id: "01a2d234-bae7-733b-8f3e-000000000004", name: "Dock mock-up", known: "elsewhere" } as const;
const ids = (text: string, ...things: Nameable[]): string[] => namedIn(text, things).map(({ id }) => id);

describe("what an answer names", () => {
	it("GIVEN a thing the agent worked on WHEN its exact name stands in the answer THEN it is named", () => {
		assert.deepEqual(ids("The Look board is ready: pick three.", BOARD), [BOARD.id]);
	});

	it("GIVEN several WHEN they are named THEN they come in the order of the words", () => {
		assert.deepEqual(ids("Compare **Notes** with the Look board.", BOARD, NOTES), [NOTES.id, BOARD.id]);
	});

	it("GIVEN one name within another WHEN the longer one is named THEN only that is", () => {
		assert.deepEqual(ids("Look at Bracket v2.", V1, V2), [V2.id]);
	});

	it("GIVEN a short everyday name of a thing not worked on WHEN the word merely occurs THEN it isn't named, unless it is marked", () => {
		assert.deepEqual(ids("Notes: the print took an hour.", NOTES), []);
		for (const marked of ["See **Notes**.", 'See "Notes".', "See “Notes”.", "See `Notes`.", "See @Notes."])
			assert.deepEqual(ids(marked, NOTES), [NOTES.id], marked);
	});

	it("GIVEN a part of a word or other letters WHEN it looks like a name THEN it isn't one", () => {
		assert.deepEqual(ids("Brackets are cheap, and a bracket holds.", V1), []);
	});

	it("GIVEN a link or an id WHEN it is a thing's THEN that is named, whatever its words are", () => {
		assert.deepEqual(ids(`[the picks](/w/x/t/${BOARD.id})`, BOARD), [BOARD.id]);
	});

	it("GIVEN a thing of another chat WHEN its full name stands there THEN it is named, unless two are called that", () => {
		assert.deepEqual(ids("The Dock mock-up waits for you.", FAR), [FAR.id]);
		assert.deepEqual(ids("The Dock mock-up waits for you.", FAR, { ...FAR, id: NOTES.id }), []);
	});

	it("GIVEN the same name here and in another chat WHEN it is named THEN the one here is meant", () => {
		assert.deepEqual(ids("See **Notes**.", { ...NOTES, id: FAR.id, known: "elsewhere" }, NOTES), [NOTES.id]);
	});

	it("GIVEN a thing the agent has just closed WHEN it says so THEN it isn't named", () => {
		assert.deepEqual(ids("Look board is closed.", { ...BOARD, known: "closed" }), []);
	});

	it("GIVEN a new thing called as the one the agent has just closed WHEN it is named THEN the new one is meant", () => {
		const old = { ...BOARD, id: V1.id, known: "closed" } as const;
		assert.deepEqual(ids("The new Look board is ready.", old, BOARD), [BOARD.id]);
	});

	it("GIVEN the answer's own heading WHEN a thing not worked on is called the same THEN it isn't named", () => {
		const steps = { ...FAR, name: "Next steps" };
		for (const heading of ["## Next steps\nPrint it.", "**Next steps:**\n- Print it.", "Next steps: print it."])
			assert.deepEqual(ids(heading, steps), [], heading);
		assert.deepEqual(ids("**Notes**\nIt took an hour.", NOTES), []);
		assert.deepEqual(ids("- Next steps\n- more", steps), [steps.id]);
	});

	it("GIVEN a thing worked on with a plain word for a name WHEN a sentence starts with the word THEN it isn't named", () => {
		const plain = { ...BOARD, name: "Test" };
		assert.deepEqual(ids("Test passed.", plain), []);
		assert.deepEqual(ids("All is well. Test passed.", plain), []);
		assert.deepEqual(ids("The Test is ready.", plain), [BOARD.id]);
	});

	it("GIVEN one thing by its id and another by its name WHEN read THEN each says where it stands", () => {
		const text = `Look board first, then [this](/t/${V1.id}).`;
		assert.deepEqual(
			namedIn(text, [V1, BOARD]).map(({ id, at }) => [id, at]),
			[
				[BOARD.id, 0],
				[V1.id, text.indexOf(V1.id)],
			],
		);
	});

	it("GIVEN a name in a block of code WHEN read THEN it isn't named", () => {
		assert.deepEqual(ids("```\nLook board\n```", BOARD), []);
	});
});

describe("whether an answer says that something is open", () => {
	for (const text of [
		"I've opened the parts beside the chat.",
		"All three parts are shown to the side.",
		"It's open in the tab next to this chat.",
		"The parts are shown beside your chat now.",
		"The guide is now in front of you, in the right panel.",
	])
		it(`GIVEN "${text}" WHEN read THEN it does`, () => assert.equal(saysItIsOpen(text), true));
	for (const text of [
		"I opened a pull request.",
		"The issue is still open.",
		"Printing is shown to take an hour.",
		"I can't open it beside the chat.",
		"Shall I open it beside the chat?",
		"The side panel of the printer is open-source.",
		"The Delete button is visible next to each row.",
		"The error is now shown beside the field.",
		"The tests open pages in a new tab.",
		"Open the file next to it.",
		"```\nIt is open beside this chat.\n```",
	])
		it(`GIVEN "${text}" WHEN read THEN it doesn't`, () => assert.equal(saysItIsOpen(text), false));
});
