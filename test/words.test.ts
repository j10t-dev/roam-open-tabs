// What an agent is told, and may pass on: where the tab really is.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PageView } from "../contract.ts";
import { answerOf, type Outcome } from "../words.ts";

const GUIDE = { id: "guide", name: "Guide", by: "agent" } as const;
const NOTES = { id: "notes", name: "Notes", by: "person" } as const;
const NOBODY: Outcome = {
	arrangement: {
		revision: 2,
		tabs: [NOTES, GUIDE],
		front: "guide",
		frontBy: "agent",
		closed: [],
		dismissed: [],
		over: [],
	},
	pages: [],
	silent: 0,
	notLoaded: 0,
	closed: [],
	kept: [],
};
const COMPUTER: PageView = {
	revision: 2,
	phone: false,
	touch: false,
	width: 2560,
	visible: ["guide"],
	writingIn: null,
	front: "open",
	kept: [],
};
const PHONE: PageView = {
	revision: 2,
	phone: true,
	touch: true,
	width: 390,
	visible: [],
	writingIn: null,
	front: "open",
	kept: [],
};
const say = (outcome: Partial<Outcome>): string => answerOf({ ...NOBODY, ...outcome }).say;

describe("where the front tab is", () => {
	it("GIVEN a page that shows it WHEN told THEN it is in front there now", () => {
		assert.deepEqual(answerOf({ ...NOBODY, pages: [COMPUTER] }), {
			tabs: [
				{ id: "notes", name: "Notes", inFront: false, openedBy: "person" },
				{ id: "guide", name: "Guide", inFront: true, openedBy: "agent" },
			],
			kept: [],
			say: '"Guide" is in front on the page they have open now.',
		});
	});

	it("GIVEN nobody has the chat open WHEN told THEN it is not said to be in front, but that it will be", () => {
		assert.deepEqual(answerOf(NOBODY).tabs[1], { id: "guide", name: "Guide", inFront: false, openedBy: "agent" });
		assert.equal(
			say({}),
			'Nobody has this chat open now. "Guide" will be in front when they open it; on a phone it is one tap away, in the row above the chat.',
		);
	});

	it("GIVEN a phone WHEN told THEN the chat stays and the tab is one tap away", () => {
		assert.equal(
			say({ pages: [PHONE] }),
			'On the phone they have open the chat stays in front: "Guide" is one tap away, in the row above it.',
		);
	});

	it("GIVEN a phone that shows another tab WHEN told THEN it isn't said to show the chat", () => {
		assert.match(
			say({ pages: [{ ...PHONE, visible: ["notes"] }] }),
			/^On the phone they have open "Notes" is in front:/,
		);
	});

	it("GIVEN a file another device opened WHEN told THEN it is not promised here", () => {
		assert.equal(
			say({ pages: [{ ...COMPUTER, visible: [], front: "elsewhere" }] }),
			`"Guide" can't be shown on the page they have open now.`,
		);
	});

	it("GIVEN a computer and a phone WHEN told THEN it is said which is which", () => {
		assert.equal(
			say({ pages: [COMPUTER, PHONE] }),
			'"Guide" is in front on the computer. On the phone the chat stays in front: "Guide" is one tap away, in the row above it.',
		);
	});

	it("GIVEN a big and a small window WHEN it is in front in one only THEN it is said which is which", () => {
		const small: PageView = { ...COMPUTER, width: 800, visible: ["notes"], writingIn: "notes" };
		assert.equal(
			say({ pages: [small, COMPUTER] }),
			'"Guide" is in front in the big window. In the small window "Guide" is open but not in front: they are writing in "Notes". It is one press away, in the row of tabs beside the chat.',
		);
	});

	it("GIVEN a window as narrow as a phone WHEN told THEN it isn't called a phone", () => {
		const narrow: PageView = { ...PHONE, touch: false, width: 411 };
		assert.match(
			say({ pages: [COMPUTER, narrow] }),
			/in front in the big window\. In the small window the chat stays in front:/,
		);
		assert.match(say({ pages: [narrow] }), /^In the small window they have open the chat stays in front:/);
	});

	it("GIVEN two phones, or two windows alike WHEN told THEN one is told from the other", () => {
		assert.match(
			say({ pages: [{ ...PHONE, visible: ["guide"] }, PHONE] }),
			/^"Guide" is in front on one phone\. On another phone the chat stays in front:/,
		);
		assert.match(
			say({ pages: [COMPUTER, { ...COMPUTER, visible: [] }] }),
			/^"Guide" is in front in one window\. In another window "Guide" is open but not in front\./,
		);
	});

	it("GIVEN a tablet and a phone WHEN told THEN it isn't called a computer", () => {
		assert.match(
			say({ pages: [{ ...COMPUTER, touch: true, width: 1180 }, PHONE] }),
			/^"Guide" is in front on the tablet\./,
		);
	});

	it("GIVEN a phone that can't show it WHEN told THEN it is not promised there", () => {
		assert.match(
			say({ pages: [COMPUTER, { ...PHONE, front: "elsewhere" }] }),
			/On the phone "Guide" can't be shown now\.$/,
		);
	});

	it("GIVEN two windows that both show it WHEN told THEN it is said once", () => {
		assert.equal(
			say({ pages: [COMPUTER, { ...COMPUTER, width: 800 }] }),
			'"Guide" is in front in the big window and in the small window.',
		);
	});

	it("GIVEN the person is writing in another tab WHEN told THEN it is said to be behind, and why", () => {
		assert.equal(
			say({ pages: [{ ...COMPUTER, visible: ["notes"], writingIn: "notes" }] }),
			'"Guide" is open but not in front: they are writing in "Notes". It is one press away, in the row of tabs beside the chat.',
		);
	});

	it("GIVEN opening it would cover what they wrote WHEN told THEN it is not said to be open yet", () => {
		assert.equal(
			say({ pages: [{ ...COMPUTER, visible: ["notes"], writingIn: "notes", front: "waits" }] }),
			'"Guide" comes to the front once they have finished writing in "Notes".',
		);
	});

	it("GIVEN it could not come to the front WHEN told THEN it is said to be one press away", () => {
		assert.equal(
			say({ pages: [{ ...COMPUTER, visible: [] }] }),
			'"Guide" is open but not in front. It is one press away, in the row of tabs beside the chat.',
		);
	});

	it("GIVEN a page without the plugin's half WHEN told THEN it has to be reloaded", () => {
		assert.match(
			say({ notLoaded: 1 }),
			/^A page with this chat has to be reloaded before it follows\. Ask them to reload it\./,
		);
	});

	it("GIVEN a page that didn't answer WHEN told THEN that is said instead of a success", () => {
		assert.equal(
			say({ silent: 1 }),
			'A page with this chat is asleep: "Guide" will be in front there when it wakes.',
		);
	});

	it("GIVEN nothing is open WHEN told THEN that is said", () => {
		assert.equal(
			say({
				arrangement: { revision: 3, tabs: [], front: null, frontBy: "agent", closed: [], dismissed: [], over: [] },
			}),
			"Nothing is open beside this chat.",
		);
	});
});

describe("what was closed", () => {
	it("GIVEN a page WHEN a tab was closed and one stays THEN each is named, with the reason", () => {
		const closed = [{ id: "old", name: "Old", by: "agent" } as const];
		const answer = answerOf({
			...NOBODY,
			pages: [COMPUTER],
			closed,
			kept: [{ id: "notes", why: "opened-by-person" }],
		});

		assert.deepEqual(answer.kept, [{ id: "notes", name: "Notes", why: "The person opened it themselves." }]);
		assert.match(answer.say, /Closed: "Old"\. Still open: "Notes"\.$/);
	});

	it("GIVEN nobody is there WHEN a tab was closed THEN it is said to be gone when they come", () => {
		const closed = [{ id: "old", name: "Old", by: "agent" } as const];
		assert.match(say({ closed }), /Gone when they open it: "Old"\.$/);
	});
});
