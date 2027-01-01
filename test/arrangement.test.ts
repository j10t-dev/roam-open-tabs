// What a change does to what is open beside a chat.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Arrangement, changed, UNKNOWN } from "../arrangement.ts";

const OLD = { id: "old", name: "Old", by: "agent" } as const;
const NEW = { id: "new", name: "New", by: "agent" } as const;
const NOTES = { id: "notes", name: "Notes", by: "person" } as const;
const SHOWN: Arrangement = { revision: 4, tabs: [OLD, NOTES, NEW], front: "new", joined: true };

describe("changing what is open", () => {
	it("GIVEN nothing known yet WHEN two tabs are opened THEN they stand in order, the last one in front", () => {
		assert.deepEqual(changed(UNKNOWN, { open: [OLD, NEW] }), {
			revision: 1,
			tabs: [OLD, NEW],
			front: "new",
			joined: false,
		});
	});

	it("GIVEN the front tab WHEN it is closed THEN the last one left is in front", () => {
		assert.deepEqual(changed(SHOWN, { close: ["new"] }), {
			revision: 5,
			tabs: [OLD, NOTES],
			front: "notes",
			joined: true,
		});
	});

	it("GIVEN a tab behind WHEN it is brought forward THEN the order stays", () => {
		assert.deepEqual(changed(SHOWN, { front: "old" }), { ...SHOWN, revision: 5, front: "old" });
	});

	it("GIVEN a front tab WHEN another is opened behind it THEN it stays in front", () => {
		const plate = { id: "plate", name: "Plate", by: "agent" } as const;
		assert.deepEqual(changed(SHOWN, { open: [plate], front: null }), {
			revision: 5,
			tabs: [OLD, NOTES, NEW, plate],
			front: "new",
			joined: true,
		});
	});

	it("GIVEN a person's tab WHEN it is opened again by an agent THEN it is still theirs, in its place", () => {
		assert.deepEqual(changed(SHOWN, { open: [{ ...NOTES, by: "agent" }] }), {
			...SHOWN,
			revision: 5,
			front: "notes",
		});
	});

	it("GIVEN a change that changes nothing WHEN it is made THEN it is the same arrangement", () => {
		assert.equal(changed(SHOWN, { close: ["gone"], front: "new" }), SHOWN);
	});

	it("GIVEN a tab that is not open WHEN it is brought forward THEN nothing changes", () => {
		assert.equal(changed(SHOWN, { front: "gone" }), SHOWN);
	});
});
