// One page following a chat's arrangement. It sends what changed here by hand, then makes what changed on the server,
// and tells what the person can see after that. Plain code over what the page can do (`Page`), which React only calls.

import type { Arrangement, Change, Tab } from "./arrangement.ts";
import type { PageView } from "./contract.ts";

/** What the page has open now, by tab id. */
export type Here = {
	readonly tabs: readonly { readonly id: string; readonly name: string; readonly unseen: boolean }[];
	/** The tab the person is at; `undefined` at the chat. */
	readonly at: string | undefined;
	readonly phone: boolean;
	readonly visible: readonly string[];
	/** Whether the person is writing in tab `id`, or left something typed in it. */
	isWrittenIn(id: string): boolean;
};

/** What a follower does on its page and asks of the server. */
export type Page = {
	/** Whether this page can open tab `id` at all: an open file's tab only opens where it was opened. */
	canOpen(id: string): boolean;
	/** Opens tab `id`, or goes to it where it is open; without `focus`, never moving where the person is. */
	open(id: string, options: { readonly focus: boolean }): void;
	close(ids: readonly string[]): void;
	change(change: Change): Promise<number>;
	show(view: PageView): void;
	/** Calls `step` again in `ms`, once. */
	again(ms: number): void;
};

/** How long what the follower did may take to show before the page is taken as it is. */
const SETTLES_MS = 1000;
/** How often it looks whether the person has finished writing. */
const LOOKS_AGAIN_MS = 1500;

export class Follower {
	readonly #page: Page;
	/** The tabs and the front one as last agreed with the server; what differs from them since, somebody did here. */
	#known: { readonly ids: readonly string[]; readonly front: string | null } | undefined;
	#followed = -1;
	#answered = 0;
	#sending = false;
	#settlesUntil: number | undefined;
	/** What it left open though the server closed it, as the person is writing there. */
	#kept: readonly string[] = [];
	/** The revision that took those back into the arrangement. */
	#keptAt: number | undefined;
	#told = "";

	constructor(page: Page) {
		this.#page = page;
	}

	/** Takes the next step there is, given the page and the server as they are now. */
	step(arrangement: Arrangement, here: Here): void {
		// An answer on its way: what the server holds doesn't have it yet.
		if (this.#sending || arrangement.revision < this.#answered) return;
		if (this.#settlesUntil !== undefined) {
			if (!sameIds(idsOf(here), this.#known?.ids ?? []) && Date.now() < this.#settlesUntil) return;
			this.#settlesUntil = undefined;
			this.#known = { ids: this.#known?.ids ?? [], front: this.#frontOf(here) };
		}
		const mine = this.#known === undefined ? firstChange(arrangement, here) : this.#changeSince(here);
		this.#know(here);
		if (mine !== undefined) {
			this.#send(mine);
			return;
		}
		const came = arrangement.revision === this.#followed ? "nothing" : this.#follow(arrangement, here);
		if (came !== "waits") this.#followed = arrangement.revision;
		if (came === "changes") {
			this.#settlesUntil = Date.now() + SETTLES_MS;
			this.#page.again(50);
			return;
		}
		const gone = this.#kept.filter((id) => !arrangement.tabs.some((tab) => tab.id === id));
		const open = here.tabs.filter(({ id }) => gone.includes(id)).map(({ id, name }) => tab(id, name, "agent"));
		if (open.length > 0) {
			this.#send({ open, front: null }, (revision) => {
				this.#keptAt = revision;
			});
			return;
		}
		this.#show(arrangement, here, came === "waits");
		if (came === "waits") this.#page.again(LOOKS_AGAIN_MS);
	}

	/** What somebody did here since the last step: a tab nobody was shown yet is an agent's, through Roam's own open. */
	#changeSince(here: Here): Change | undefined {
		const known = this.#known!;
		const ids = idsOf(here);
		const open = here.tabs
			.filter(({ id }) => !known.ids.includes(id))
			.map(({ id, name, unseen }) => tab(id, name, unseen ? "agent" : "person"));
		const close = known.ids.filter((id) => !ids.includes(id));
		const front = this.#frontOf(here);
		const moved = front !== known.front && front !== null;
		if (open.length === 0 && close.length === 0 && !moved) return undefined;
		return { open, close, front: moved ? front : null };
	}

	/** Makes `arrangement` here; `waits` where that would cover what the person wrote. */
	#follow({ revision, tabs, front }: Arrangement, here: Here): "nothing" | "changes" | "waits" {
		const has = (id: string): boolean => here.tabs.some((each) => each.id === id);
		const missing = tabs.map(({ id }) => id).filter((id) => !has(id) && this.#page.canOpen(id));
		const written = here.visible.find((id) => id !== front && here.isWrittenIn(id));
		const extra = idsOf(here).filter((id) => !tabs.some((each) => each.id === id));
		const keeping = extra.filter((id) => here.isWrittenIn(id));
		if (revision !== this.#keptAt) this.#kept = keeping;
		const closing = extra.filter((id) => !keeping.includes(id));
		if (closing.length > 0) {
			this.#page.close(closing);
			this.#known = { ids: idsOf(here).filter((id) => !closing.includes(id)), front: this.#known?.front ?? null };
		}
		// A tab opened while the person is at the chat covers the one in front, and what was typed there is gone.
		if (written !== undefined && here.at === undefined && !here.phone && missing.length > 0) return "waits";
		for (const id of missing) if (id !== front) this.#page.open(id, { focus: false });

		const isReading = here.at !== undefined && here.at !== front && !closing.includes(here.at);
		const mayFront = !here.phone && written === undefined;
		// At the chat, each tab opened comes before the others.
		const isBehind = front !== null && (!here.visible.includes(front) || (!isReading && missing.length > 0));
		let moves = false;
		if (front !== null && missing.includes(front)) {
			this.#page.open(front, { focus: mayFront && isReading });
		} else if (front !== null && has(front) && mayFront && isBehind) {
			moves = isReading || !here.isWrittenIn(front);
			if (isReading) this.#page.open(front, { focus: true });
			else if (!here.isWrittenIn(front)) {
				// Roam brings an open tab forward only together with the cursor; a new one comes to the front without it.
				this.#page.close([front]);
				this.#page.open(front, { focus: false });
			}
		}
		const ids = [...idsOf(here).filter((id) => !closing.includes(id)), ...missing];
		this.#known = { ids, front: this.#known?.front ?? null };
		return moves || closing.length > 0 || missing.length > 0 ? "changes" : "nothing";
	}

	#know(here: Here): void {
		this.#known = { ids: idsOf(here), front: this.#frontOf(here) };
	}

	/** The tab in front here. At the chat on a phone none can be seen: the one before stays it. */
	#frontOf({ at, visible }: Here): string | null {
		const before = this.#known?.front ?? null;
		if (at !== undefined && visible.includes(at)) return at;
		if (before !== null && visible.includes(before)) return before;
		return visible[0] ?? before;
	}

	#send(change: Change, made?: (revision: number) => void): void {
		this.#sending = true;
		const done = (revision: number): void => {
			this.#answered = revision;
			made?.(revision);
			this.#sending = false;
			this.#page.again(0);
		};
		// Refused or cut off: the server's word holds, and the next step follows it.
		this.#page.change(change).then(done, () => done(0));
	}

	#show({ revision, front }: Arrangement, here: Here, waits: boolean): void {
		const isFrontSeen = front !== null && here.visible.includes(front);
		const view: PageView = {
			revision,
			phone: here.phone,
			visible: [...here.visible],
			writingIn: (isFrontSeen ? undefined : here.visible.find((id) => here.isWrittenIn(id))) ?? null,
			waits,
			kept: [...this.#kept],
		};
		const told = JSON.stringify(view);
		if (told === this.#told) return;
		this.#told = told;
		this.#page.show(view);
	}
}

/** What a page brings with it: everything, for a chat nobody arranged yet; else only a tab a link led straight to. */
function firstChange(arrangement: Arrangement, { tabs, at }: Here): Change | undefined {
	if (arrangement.revision === 0) {
		if (tabs.length === 0) return undefined;
		return { open: tabs.map(({ id, name }) => tab(id, name, "agent")), ...(at === undefined ? {} : { front: at }) };
	}
	const led = tabs.find(({ id }) => id === at && !arrangement.tabs.some((each) => each.id === id));
	return led && { open: [tab(led.id, led.name, "person")] };
}

function idsOf({ tabs }: Here): readonly string[] {
	return tabs.map(({ id }) => id);
}

function sameIds(some: readonly string[], others: readonly string[]): boolean {
	return some.length === others.length && some.every((id) => others.includes(id));
}

function tab(id: string, name: string, by: Tab["by"]): Tab {
	return { id, name, by };
}
