// What a change does to what is open beside a chat.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Arrangement, type Change, changed, UNKNOWN, withoutShown } from "../arrangement.ts";

const OLD = { id: "old", name: "Old", by: "agent" } as const;
const NEW = { id: "new", name: "New", by: "agent" } as const;
const NOTES = { id: "notes", name: "Notes", by: "person" } as const;
const SHOWN: Arrangement = {
	revision: 4,
	tabs: [OLD, NOTES, NEW],
	front: "new",
	frontBy: "agent",
	closed: [],
	dismissed: [],
	over: [],
};

describe("changing what is open", () => {
	it("GIVEN nothing known yet WHEN two tabs are opened THEN they stand in order, the last one in front", () => {
		assert.deepEqual(changed(UNKNOWN, { by: "agent", open: [OLD, NEW] }), {
			revision: 1,
			tabs: [OLD, NEW],
			front: "new",
			frontBy: "agent",
			closed: [],
			dismissed: [],
			over: [],
		});
	});

	it("GIVEN the front tab WHEN it is closed THEN the last one left is in front", () => {
		assert.deepEqual(changed(SHOWN, { by: "agent", close: ["new"] }), {
			revision: 5,
			tabs: [OLD, NOTES],
			front: "notes",
			frontBy: "agent",
			closed: ["new"],
			dismissed: [],
			over: [],
		});
	});

	it("GIVEN a tab behind WHEN it is brought forward THEN the order stays", () => {
		assert.deepEqual(changed(SHOWN, { by: "agent", front: "old" }), { ...SHOWN, revision: 5, front: "old" });
	});

	it("GIVEN a front tab WHEN another is opened behind it THEN it stays in front", () => {
		const plate = { id: "plate", name: "Plate", by: "agent" } as const;
		assert.deepEqual(changed(SHOWN, { by: "agent", open: [plate], front: null }), {
			revision: 5,
			tabs: [OLD, NOTES, NEW, plate],
			front: "new",
			frontBy: "agent",
			closed: [],
			dismissed: [],
			over: [],
		});
	});

	it("GIVEN a person's tab WHEN it is opened again by an agent THEN it is still theirs, in its place", () => {
		assert.deepEqual(changed(SHOWN, { by: "agent", open: [{ ...NOTES, by: "agent" }] }), {
			...SHOWN,
			revision: 5,
			front: "notes",
		});
	});

	it("GIVEN a change that changes nothing WHEN it is made THEN it is the same arrangement", () => {
		assert.equal(changed(SHOWN, { by: "agent", open: [NEW], front: "new" }), SHOWN);
	});

	it("GIVEN a tab only some other device may have WHEN it is closed THEN that is remembered, until it is opened again", () => {
		const closed = changed(SHOWN, { by: "agent", close: ["elsewhere"] });
		assert.deepEqual(closed, { ...SHOWN, revision: 5, closed: ["elsewhere"] });
		assert.equal(changed(closed, { by: "agent", close: ["elsewhere"] }), closed);

		const again = changed(closed, { by: "agent", open: [{ id: "elsewhere", name: "Elsewhere", by: "person" }] });
		assert.deepEqual(again.closed, []);
	});

	describe("once a question is over", () => {
		it("GIVEN tabs it showed WHEN nobody touched them THEN they go, and no other does", () => {
			const after = withoutShown(SHOWN, ["new", "elsewhere"]);
			assert.deepEqual(
				[after.tabs.map(({ id }) => id), after.front, after.dismissed],
				[["old", "notes"], "notes", []],
			);
			assert.equal(withoutShown(SHOWN, ["elsewhere"]), SHOWN);
		});

		it("GIVEN a tab that went with its question WHEN an answer only mentions it THEN it stays closed, until somebody shows it", () => {
			const over = withoutShown(SHOWN, ["new"]);
			const named: Change = { open: [NEW], by: "itself" };
			assert.equal(changed(over, { ...named, mentioned: ["new"] }), over);
			const again = changed(over, named);
			assert.equal(again.front, "new");
			const closed = changed(again, { close: ["new"], by: "agent" });
			assert.equal(changed(closed, { ...named, mentioned: ["new"] }).front, "new");
		});

		it("GIVEN a tab the person went to, or opened WHEN it is over THEN it stays", () => {
			const went = changed(SHOWN, { front: "new", by: "person" });
			assert.equal(withoutShown(went, ["new"]), went);
			const opened = changed(SHOWN, { open: [{ id: "mine", name: "Mine", by: "person" }], by: "person" });
			assert.equal(withoutShown(opened, ["mine"]), opened);
		});
	});

	describe("by itself", () => {
		const board = { id: "board", name: "Board", by: "agent" } as const;
		const itself: Change = { open: [board], front: "board", by: "itself" };

		it("GIVEN the agent's own tab in front WHEN one opens by itself THEN that comes to the front", () => {
			assert.equal(changed(SHOWN, itself).front, "board");
			assert.equal(changed(UNKNOWN, itself).front, "board");
		});

		it("GIVEN a tab the person chose WHEN one opens by itself THEN it stands beside it", () => {
			const chosen = changed(SHOWN, { front: "old", by: "person" });
			const after = changed(chosen, itself);
			assert.deepEqual([after.front, after.frontBy, after.tabs.at(-1)], ["old", "person", board]);
		});

		it("GIVEN a tab the person chose WHEN one opens by itself while nobody is there THEN it waits in front, and theirs stays open", () => {
			const chosen = changed(SHOWN, { front: "old", by: "person" });
			const after = changed(chosen, itself, { isWatched: false });
			assert.deepEqual([after.front, after.tabs.some(({ id }) => id === "old")], ["board", true]);
			const closed = changed(after, { close: ["board"], by: "person" });
			assert.equal(changed(closed, itself, { isWatched: false }), closed);
		});

		it("GIVEN the person has gone to the agent's tab WHEN one opens by itself THEN theirs stays", () => {
			assert.equal(changed(changed(SHOWN, { front: "new", by: "person" }), itself).front, "new");
		});

		it("GIVEN a tab the person closed WHEN it is named again THEN it stays closed, until somebody opens it", () => {
			const closed = changed(changed(SHOWN, itself), { close: ["board"], by: "person" });
			assert.equal(changed(closed, itself), closed);
			const again = changed(closed, { ...itself, by: "agent" });
			assert.deepEqual([again.front, again.dismissed], ["board", []]);
		});

		it("GIVEN the first of three was closed by hand WHEN they are named THEN the second is in front", () => {
			const closed = changed(changed(SHOWN, itself), { close: ["board"], by: "person", frontBy: "agent" });
			const tab = (id: string) => ({ id, name: id, by: "agent" }) as const;
			assert.equal(changed(closed, { ...itself, open: [board, tab("two"), tab("three")] }).front, "two");
		});

		it("GIVEN a person closed the tab in front WHEN the one behind it shows THEN that isn't their choice", () => {
			const closed = changed(SHOWN, { close: ["new"], front: "old", by: "person", frontBy: "agent" });
			assert.deepEqual([closed.front, closed.frontBy, closed.dismissed], ["old", "agent", ["new"]]);
			assert.equal(changed(closed, itself).front, "board");
		});

		it("GIVEN a tab an agent closed WHEN it is named later THEN it opens", () => {
			assert.equal(
				changed(changed(SHOWN, { close: ["old"], by: "agent" }), { open: [OLD], by: "itself" }).front,
				"old",
			);
		});
	});

	it("GIVEN a tab that is not open WHEN it is brought forward THEN nothing changes", () => {
		assert.equal(changed(SHOWN, { by: "agent", front: "gone" }), SHOWN);
	});
});
