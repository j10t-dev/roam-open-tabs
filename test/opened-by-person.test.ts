// Who opened a tab, as a page can tell: an agent's open never shows at once, a person's does.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openedByPerson } from "../opened-by-person.ts";

describe("who opened a tab", () => {
	it("GIVEN a chat seen before WHEN a tab comes that nobody was shown yet THEN an agent opened it, and a shown one the person", () => {
		assert.deepEqual(
			openedByPerson({}, [
				{ pane: "thing:bracket", unseen: true },
				{ pane: "thing:notes", unseen: false },
			]),
			{ "thing:bracket": false, "thing:notes": true },
		);
	});

	it("GIVEN an agent's tab WHEN the person has looked at it THEN it is still the agent's", () => {
		assert.deepEqual(openedByPerson({ "thing:bracket": false }, [{ pane: "thing:bracket", unseen: false }]), {
			"thing:bracket": false,
		});
	});

	it("GIVEN a chat never seen before WHEN it already has tabs THEN none counts as the person's", () => {
		assert.deepEqual(openedByPerson(null, [{ pane: "thing:old", unseen: false }]), { "thing:old": false });
	});

	it("GIVEN a tab that was closed WHEN the person opens it again THEN it is theirs", () => {
		const afterClose = openedByPerson({ "thing:bracket": false }, []);

		assert.deepEqual(openedByPerson(afterClose, [{ pane: "thing:bracket", unseen: false }]), {
			"thing:bracket": true,
		});
	});
});
