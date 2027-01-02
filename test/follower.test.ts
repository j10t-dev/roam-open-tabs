// One page following a chat's arrangement, over a page that is only its tabs: what it does, asks and tells.
import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { type Arrangement, type Change, changed, UNKNOWN } from "../arrangement.ts";
import type { PageView } from "../contract.ts";
import { Follower, type Here, type Page } from "../follower.ts";

const tab = (id: string, by: "agent" | "person" = "agent") => ({ id, name: id, by });
/** A tab the person opened by going to it. */
const theirs = (id: string) => ({ ...tab(id, "person"), touched: true });
const SHOWN: Arrangement = {
	revision: 3,
	tabs: [tab("guide"), tab("plate")],
	front: "plate",
	frontBy: "agent",
	closed: [],
	dismissed: [],
	over: [],
};

/** A page of tabs: the last one opened is the one in front, as on Roam's while the person is at the chat. */
class TestPage implements Page {
	tabs: { id: string; name: string; unseen: boolean }[] = [];
	front: string | undefined;
	at: string | undefined;
	preview: string | undefined;
	writtenIn: string | undefined;
	opensOnlyHere: string[] = [];
	/** Views whose plugin isn't there now. */
	away: string[] = [];
	lastSeen: number | undefined = undefined;
	lastAt: string | null | undefined = undefined;
	isCutOff = false;
	isTold = true;
	server: Arrangement = UNKNOWN;
	sent: Change[] = [];
	told: PageView[] = [];
	#follower = new Follower(this);

	canOpen = (id: string): boolean => !this.opensOnlyHere.includes(id) && !this.away.includes(id);
	canDraw = (id: string): boolean => !this.away.includes(id);
	open = (id: string, { focus }: { focus: boolean }): void => {
		if (!this.canOpen(id)) return;
		const isOpen = this.tabs.some((each) => each.id === id);
		if (!isOpen) this.tabs.push({ id, name: id, unseen: !focus });
		if (focus || (!isOpen && this.at === undefined)) this.front = id;
		if (focus) this.preview = undefined;
		if (focus) this.at = id;
	};
	close = (ids: readonly string[]): void => {
		this.tabs = this.tabs.filter(({ id }) => !ids.includes(id));
		if (this.front !== undefined && ids.includes(this.front)) this.front = this.tabs.at(-1)?.id;
	};
	reveal = (id: string): boolean => {
		this.front = id;
		return true;
	};
	change = async (change: Change): Promise<number> => {
		if (this.isCutOff) throw new Error("the link dropped");
		this.sent.push(change);
		this.server = changed(this.server, change);
		return this.server.revision;
	};
	show = async (view: PageView): Promise<void> => {
		this.told.push(view);
	};
	used: string[] = [];
	takeUsed = (): readonly string[] => this.used.splice(0);
	again = (): void => {};
	seen = (): number | undefined => this.lastSeen;
	leftAt = (): string | null | undefined => this.lastAt;
	saw = (revision: number, at: string | undefined): void => {
		this.lastSeen = revision;
		this.lastAt = at ?? null;
	};

	/** Lets it take every step there is. */
	async settle(): Promise<void> {
		for (let step = 0; step < 12; step++) {
			this.#follower.step(this.server, this.#here(), this.isTold);
			await Promise.resolve();
			await Promise.resolve();
			mock.timers.tick(200);
		}
	}
	/** The person opens, or goes to, a tab. */
	press(id: string): void {
		if (!this.tabs.some((each) => each.id === id)) this.tabs.push({ id, name: id, unseen: false });
		this.front = id;
		this.at = id;
	}
	#here(): Here {
		return {
			tabs: this.tabs.filter(({ id }) => !this.away.includes(id)),
			at: this.at,
			phone: false,
			touch: false,
			width: 1280,
			visible: this.front === undefined || this.front === this.preview ? [] : [this.front],
			preview: this.preview,
			isWrittenIn: (id) => this.writtenIn === id,
		};
	}
}

let page: TestPage;
beforeEach(() => {
	mock.timers.reset();
	mock.timers.enable({ apis: ["Date"] });
	page = new TestPage();
});

describe("a page's first look at a chat", () => {
	it("GIVEN an agent arranged it before any page came WHEN the page has tabs from before THEN they join, behind the agent's", async () => {
		page.server = SHOWN;
		page.tabs = [{ id: "old", name: "old", unseen: false }];
		page.front = "old";

		await page.settle();

		assert.deepEqual(
			page.server.tabs.map(({ id }) => id),
			["guide", "plate", "old"],
		);
		assert.deepEqual({ server: page.server.front, here: page.front }, { server: "plate", here: "plate" });
	});

	it("GIVEN tabs this device had from before WHEN somebody has closed one of them since THEN only that one goes", async () => {
		page.server = { ...SHOWN, closed: ["old"] };
		page.tabs = ["old", "side:list"].map((id) => ({ id, name: id, unseen: false }));

		await page.settle();

		assert.deepEqual(page.tabs.map(({ id }) => id).sort(), ["guide", "plate", "side:list"]);
		assert.deepEqual(page.server.tabs.at(-1), tab("side:list"));
	});

	it("GIVEN a page left at a tab WHEN an agent has closed that since THEN it is gone", async () => {
		page.server = { ...SHOWN, closed: ["old"] };
		page.lastSeen = 2;
		page.press("old");

		await page.settle();

		assert.deepEqual(page.tabs.map(({ id }) => id).sort(), ["guide", "plate"]);
	});

	it("GIVEN a link to a tab that was closed before WHEN the person follows it THEN it is open again, and theirs", async () => {
		page.server = { ...SHOWN, closed: ["old"] };
		page.lastSeen = 3;
		page.press("old");

		await page.settle();

		assert.deepEqual(page.server.tabs.at(-1), theirs("old"));
		assert.equal(page.front, "old");
	});

	it("GIVEN a link to a tab that is open WHEN nothing changed since the last visit THEN the person stays at it", async () => {
		page.server = SHOWN;
		page.lastSeen = 3;
		page.tabs = ["guide", "plate"].map((id) => ({ id, name: id, unseen: false }));
		page.press("guide");

		await page.settle();

		assert.deepEqual({ server: page.server.front, here: page.front }, { server: "guide", here: "guide" });
	});

	it("GIVEN a page left at one tab WHEN an agent has put another in front since THEN that one is in front", async () => {
		page.server = SHOWN;
		page.lastSeen = 2;
		page.tabs = ["guide", "plate"].map((id) => ({ id, name: id, unseen: false }));
		page.press("guide");

		await page.settle();

		assert.equal(page.front, "plate");
	});
});

describe("a tab the person picked in Search or by a link, in a chat with news", () => {
	beforeEach(() => {
		page.lastSeen = 2;
		page.lastAt = null;
	});

	it("GIVEN its tab was closed since WHEN they come by it THEN it stays open and in front", async () => {
		page.server = { ...SHOWN, closed: ["old"] };
		page.press("old");

		await page.settle();

		assert.deepEqual([page.front, page.server.front, page.server.frontBy], ["old", "old", "person"]);
	});

	it("GIVEN another tab was put in front since WHEN they come by it THEN it stays in front", async () => {
		page.server = SHOWN;
		page.tabs = ["guide", "plate"].map((id) => ({ id, name: id, unseen: false }));
		page.press("guide");

		await page.settle();

		assert.deepEqual([page.front, page.server.front], ["guide", "guide"]);
	});

	it("GIVEN they had left the chat at that very tab WHEN an agent has closed it since THEN it is gone", async () => {
		page.lastAt = "old";
		page.server = { ...SHOWN, closed: ["old"] };
		page.press("old");

		await page.settle();

		assert.equal(page.front, "plate");
	});
});

describe("a page left with a preview open", () => {
	beforeEach(() => {
		page.tabs = ["guide", "plate"].map((id) => ({ id, name: id, unseen: false }));
		page.preview = "file";
		page.front = "file";
	});

	it("GIVEN something named opened since WHEN they come back THEN that is in front", async () => {
		page.lastSeen = 3;
		page.server = changed(SHOWN, { open: [tab("board")], by: "itself" }, { isWatched: false });
		await page.settle();

		assert.equal(page.front, "board");
	});

	it("GIVEN nothing new WHEN they come back THEN the preview is as they left it", async () => {
		page.server = changed(SHOWN, { front: "plate", by: "itself" }, { isWatched: false });
		page.lastSeen = page.server.revision;
		await page.settle();

		assert.equal(page.front, "file");
	});
});

describe("what the person used", () => {
	const touched = (): string[] => page.server.tabs.filter((each) => each.touched === true).map(({ id }) => id);
	beforeEach(async () => {
		page.server = SHOWN;
		await page.settle();
	});

	it("GIVEN a tab beside the front one WHEN they scroll in it THEN it is known as used, and the front one stays", async () => {
		page.used = ["guide"];
		await page.settle();
		assert.deepEqual([touched(), page.server.front, page.server.frontBy], [["guide"], "plate", "agent"]);
	});

	it("GIVEN a change on its way WHEN they scroll meanwhile THEN that isn't forgotten", async () => {
		page.isCutOff = true;
		page.press("guide");
		page.used = ["plate"];
		await page.settle();
		page.isCutOff = false;
		page.used.push("plate");
		await page.settle();
		assert.deepEqual(touched().sort(), ["guide", "plate"]);
	});

	it("GIVEN they are at a tab WHEN an agent puts another in front THEN that isn't theirs until they use it", async () => {
		page.press("guide");
		await page.settle();
		page.server = changed(page.server, { open: [tab("board")], by: "agent" });
		await page.settle();
		assert.deepEqual([page.at, touched()], ["board", ["guide"]]);
		page.used = ["board"];
		await page.settle();
		assert.deepEqual(touched(), ["guide", "board"]);
	});
});

describe("a page that follows", () => {
	beforeEach(async () => {
		page.server = SHOWN;
		await page.settle();
		page.sent = [];
	});

	it("GIVEN a person's tab WHEN the link drops before it is told THEN it is told later, not closed", async () => {
		page.isCutOff = true;
		page.press("notes");
		await page.settle();
		page.isCutOff = false;
		await page.settle();

		assert.deepEqual(page.server.tabs.at(-1), theirs("notes"));
		page.server = changed(page.server, { by: "agent", close: ["guide"] });
		await page.settle();
		assert.deepEqual(page.tabs.map(({ id }) => id).sort(), ["notes", "plate"]);
	});

	it("GIVEN a plugin's own view WHEN that plugin is away for a while THEN its tab isn't taken for closed", async () => {
		page.press("side:list");
		await page.settle();
		page.away = ["side:list"];
		await page.settle();
		page.server = changed(page.server, { by: "agent", close: ["guide"] });
		await page.settle();
		page.away = [];
		await page.settle();

		assert.deepEqual(
			page.server.tabs.find(({ id }) => id === "side:list"),
			theirs("side:list"),
		);
		assert.ok(page.tabs.some(({ id }) => id === "side:list"));
	});

	it("GIVEN a view whose plugin is away WHEN somebody closes it meanwhile THEN it goes when the plugin is back", async () => {
		page.press("side:list");
		await page.settle();
		page.at = undefined;
		page.away = ["side:list"];
		page.front = "plate";
		await page.settle();
		page.server = changed(page.server, { by: "agent", close: ["side:list"] });
		await page.settle();
		page.away = [];
		await page.settle();

		assert.ok(!page.server.tabs.some(({ id }) => id === "side:list"));
		assert.ok(!page.tabs.some(({ id }) => id === "side:list"));
	});

	it("GIVEN the front view's plugin is away WHEN another tab shows meanwhile THEN the front one stays it for everybody", async () => {
		page.press("side:list");
		await page.settle();
		page.at = undefined;
		page.away = ["side:list"];
		page.front = "plate";

		await page.settle();

		assert.equal(page.server.front, "side:list");
	});

	it("GIVEN a file that only opens here WHEN it becomes the front one THEN it isn't closed to bring it forward", async () => {
		page.opensOnlyHere = ["side:file"];
		page.press("side:file");
		await page.settle();
		page.at = undefined;
		page.server = changed(page.server, { by: "agent", open: [tab("new")] });
		await page.settle();
		page.server = changed(page.server, { by: "agent", front: "side:file" });

		await page.settle();

		assert.ok(page.tabs.some(({ id }) => id === "side:file"));
		assert.ok(page.server.tabs.some(({ id }) => id === "side:file"));
	});

	it("GIVEN an agent's tab that was looked at before the page could tell WHEN it is told THEN it is still the agent's", async () => {
		page.isCutOff = true;
		page.press("notes");
		await page.settle();
		page.tabs.push({ id: "terminal", name: "terminal", unseen: true });
		await page.settle();
		page.tabs = page.tabs.map((each) => ({ ...each, unseen: false }));
		page.isCutOff = false;

		await page.settle();

		assert.equal(page.server.tabs.find(({ id }) => id === "terminal")?.by, "agent");
	});

	it("GIVEN the server forgot the page WHEN the link is back THEN it tells again what it shows", async () => {
		const before = page.told.length;
		page.isTold = false;

		await page.settle();

		assert.ok(page.told.length > before);
		assert.deepEqual(page.told.at(-1), page.told[before - 1]);
	});

	it("GIVEN a tab the person has gone to WHEN something named opens by itself THEN theirs stays in front, and the new one is unseen", async () => {
		page.press("guide");
		await page.settle();
		page.at = undefined;
		page.server = changed(page.server, { open: [tab("board")], by: "itself" });
		await page.settle();

		assert.deepEqual([page.front, page.server.front], ["guide", "guide"]);
		assert.equal(page.tabs.find(({ id }) => id === "board")?.unseen, true);
	});

	it("GIVEN a preview the person reads WHEN something named opens by itself THEN the preview stays in sight", async () => {
		page.preview = "file";
		page.server = changed(page.server, { open: [tab("board")], by: "itself" });
		await page.settle();

		assert.equal(page.front, "file");
		assert.ok(page.tabs.some(({ id }) => id === "board"));
	});

	it("GIVEN only what agents put there WHEN something named opens by itself THEN it is in front", async () => {
		page.server = changed(page.server, { open: [tab("board")], by: "itself" });
		await page.settle();

		assert.equal(page.front, "board");
	});

	it("GIVEN a tab the person closed WHEN it is named again THEN it doesn't come back", async () => {
		page.close(["guide"]);
		await page.settle();
		page.server = changed(page.server, { open: [tab("guide")], by: "itself" });
		await page.settle();

		assert.ok(!page.tabs.some(({ id }) => id === "guide"));
	});

	it("GIVEN nothing changed WHEN it looks again and again THEN it changes nothing", async () => {
		await page.settle();

		assert.deepEqual(page.sent, []);
	});
});
