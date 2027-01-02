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
	readonly touch: boolean;
	readonly width: number;
	readonly visible: readonly string[];
	/** A preview the person can see: a tab they opened with one press, which the next one replaces. No tab of the chat's. */
	readonly preview?: string | undefined;
	/** Whether the person is writing in tab `id`, or left something typed in it. */
	isWrittenIn(id: string): boolean;
};

/** What a follower does on its page and asks of the server. */
export type Page = {
	/** Whether this page can open tab `id` at all: an open file's tab only opens where a person opens it. */
	canOpen(id: string): boolean;
	/** Whether there is anything that draws tab `id` now: no view is drawn while its plugin is updated or off. */
	canDraw(id: string): boolean;
	/** Opens tab `id`, or goes to it where it is open; without `focus`, never moving where the person is. */
	open(id: string, options: { readonly focus: boolean }): void;
	close(ids: readonly string[]): void;
	/** Shows open tab `id` in its panel, without moving where the person is. Answers whether this page can. */
	reveal(id: string): boolean;
	/** The open tabs the person has used since this was last asked: scrolled or pressed in, or rested on. */
	takeUsed(): readonly string[];
	/** Answers the revision it made; rejects when it didn't arrive. */
	change(change: Change): Promise<number>;
	/** Rejects when it didn't arrive. */
	show(view: PageView): Promise<void>;
	/** Calls `step` again in `ms`, once. */
	again(ms: number): void;
	/** The last revision this device showed. */
	seen(): number | undefined;
	/** The tab the person was at then, `null` at the chat; `undefined` where that isn't known. */
	leftAt(): string | null | undefined;
	saw(revision: number, at: string | undefined): void;
};

/** How long what the follower did may take to show before the page is taken as it is. */
const SETTLES_MS = 1000;
/** How often it looks whether the person has finished writing, or the server can be reached. */
const LOOKS_AGAIN_MS = 1500;

/** The tabs and the front one as last agreed with the server; what differs from them since, somebody did here. */
type Known = { readonly ids: readonly string[]; readonly front: string | null };

export class Follower {
	readonly #page: Page;
	#known: Known | undefined;
	#followed = -1;
	/** The revision whose front tab it has brought forward, or left behind for a reason. */
	#broughtFor = -1;
	#answered = 0;
	#sending = false;
	#settlesUntil: number | undefined;
	/** What it left open though the server closed it, as the person is writing there. */
	#kept: readonly string[] = [];
	/** The revision that took those back into the arrangement. */
	#keptAt: number | undefined;
	/** Tabs that came without being shown to anybody: agents', through Roam's own open. */
	#agents: readonly string[] = [];
	/** Tabs whose plugin is being updated or is off: they aren't drawn, and nobody closed them. */
	#away: readonly string[] = [];
	/** The front tab that came while nobody was at this page: they haven't seen it, whatever they left open. */
	#cameMeanwhile: string | null = null;
	/** The tab it went to for an agent while the person was at another: being there isn't their doing. */
	#wentTo: string | undefined;
	#told = "";

	constructor(page: Page) {
		this.#page = page;
	}

	/** Takes the next step there is, given the page and the server as they are now. */
	step(arrangement: Arrangement, here: Here, isTold: boolean): void {
		if (!isTold) this.#told = "";
		this.#agents = here.tabs.filter(({ id, unseen }) => unseen || this.#agents.includes(id)).map(({ id }) => id);
		// An answer on its way: what the server holds doesn't have it yet.
		if (this.#sending || arrangement.revision < this.#answered) return;
		if (this.#settlesUntil !== undefined) {
			if (!sameIds(idsOf(here), this.#known?.ids ?? []) && Date.now() < this.#settlesUntil) return;
			this.#settlesUntil = undefined;
			this.#known = { ids: this.#known?.ids ?? [], front: this.#frontOf(here) };
		}

		this.#minds(arrangement, here);
		const before = this.#known;
		const mine = before === undefined ? this.#firstChange(arrangement, here) : this.#changeSince(before, here);
		this.#known = { ids: idsOf(here), front: this.#frontOf(here) };
		if (mine !== undefined) {
			this.#send(mine, before);
			return;
		}

		const theirs = this.#usedBy(here, arrangement);
		if (theirs !== undefined) {
			this.#send(theirs, this.#known);
			return;
		}

		const came = arrangement.revision === this.#followed ? "nothing" : this.#follow(arrangement, here);
		if (came !== "waits") this.#followed = arrangement.revision;
		if (came === "changes" || (came === "nothing" && this.#bringsForward(arrangement, here))) {
			this.#settlesUntil = Date.now() + SETTLES_MS;
			this.#page.again(50);
			return;
		}
		const gone = this.#kept.filter((id) => !arrangement.tabs.some((tab) => tab.id === id));
		const open = here.tabs
			.filter(({ id }) => gone.includes(id))
			.map(({ id, name }) => ({ ...tab(id, name, "agent"), touched: true }));
		if (open.length > 0) {
			this.#send({ open, front: null, by: "agent" }, this.#known, (revision) => {
				this.#keptAt = revision;
			});
			return;
		}
		this.#show(arrangement, here, came === "waits");
		if (came === "waits") this.#page.again(LOOKS_AGAIN_MS);
		else this.#page.saw(arrangement.revision, here.at);
	}

	/**
	 * What the person used here that the server doesn't know of yet. A tab an agent put in front becomes theirs as they
	 * go to it or read on in it: then nothing covers it by itself, and it stays when its question is over.
	 */
	#usedBy(here: Here, { tabs, front, frontBy }: Arrangement): Change | undefined {
		if (here.at !== this.#wentTo) this.#wentTo = undefined;
		const at = here.at === this.#wentTo ? undefined : here.at;
		const used = [...new Set([...this.#page.takeUsed(), ...(at === undefined ? [] : [at])])];
		const isNew = (id: string): boolean => tabs.some((each) => each.id === id && each.touched !== true);
		const takesFront = front !== null && used.includes(front) && frontBy !== "person";
		if (!takesFront && !used.some(isNew)) return undefined;
		return { touched: used, front: takesFront ? front : null, by: "person" };
	}

	/** Keeps account of tabs that leave and come back with their plugin. One that was closed meanwhile goes now. */
	#minds({ closed }: Arrangement, here: Here): void {
		const ids = idsOf(here);
		const back = this.#away.filter((id) => ids.includes(id));
		const left = (this.#known?.ids ?? []).filter((id) => !ids.includes(id) && !this.#page.canDraw(id));
		this.#away = [...this.#away.filter((id) => !back.includes(id)), ...left];
		if (back.length === 0 || this.#known === undefined) return;
		this.#known = { ...this.#known, ids: [...this.#known.ids, ...back] };
		if (back.some((id) => closed.includes(id))) this.#followed = -1;
	}

	/** What a page brings with it: every tab nobody closed, and the one a link led to. */
	#firstChange({ tabs, front, revision, closed }: Arrangement, here: Here): Change | undefined {
		const seen = this.#page.seen();
		const leftAt = this.#page.leftAt();
		// At another tab than they left: Search or a link led them there, whatever is new.
		const isPicked = here.at !== undefined && leftAt !== undefined && here.at !== leftAt;
		const isNews = seen !== undefined && revision > seen && !isPicked;
		if (isNews) this.#cameMeanwhile = front;
		const isNew = (id: string): boolean => !tabs.some((each) => each.id === id);
		// Nobody knows who opened what was here before; the tab the person is at is theirs.
		const open = here.tabs
			.filter(({ id }) => isNew(id) && (!closed.includes(id) || (id === here.at && !isNews)))
			.map(({ id, name }) => tab(id, name, id === here.at && revision > 0 ? "person" : "agent"));
		// A page left at a tab comes back to it too: then what an agent put in front since goes first.
		const at = here.at !== undefined && here.at !== front && (!isNews || open.some(({ id }) => id === here.at));
		if (open.length === 0 && !at) return undefined;
		if (at) return { open, front: here.at ?? null, by: "person" };
		return { open, front: revision === 0 ? (here.visible[0] ?? null) : null, by: "agent" };
	}

	/** What somebody did here since `known`. */
	#changeSince(known: Known, here: Here): Change | undefined {
		const ids = idsOf(here);
		const open = here.tabs
			.filter(({ id }) => !known.ids.includes(id))
			.map(({ id, name }) => tab(id, name, this.#agents.includes(id) ? "agent" : "person"));
		const close = known.ids.filter((id) => !ids.includes(id) && !this.#away.includes(id));
		const front = this.#frontOf(here);
		const moved = front !== known.front && front !== null;
		if (open.length === 0 && close.length === 0 && !moved) return undefined;
		const frontBy = moved && front === here.at ? "person" : "agent";
		return { open, close, front: moved ? front : null, by: close.length > 0 ? "person" : frontBy, frontBy };
	}

	/** Closes and opens here what `arrangement` says; `waits` where that would cover what the person wrote. */
	#follow({ revision, tabs, front, frontBy, closed }: Arrangement, here: Here): "nothing" | "changes" | "waits" {
		const extra = idsOf(here).filter((id) => closed.includes(id));
		const written = extra.filter((id) => here.isWrittenIn(id));
		if (revision !== this.#keptAt) this.#kept = written;
		const closing = extra.filter((id) => !written.includes(id));
		const left = idsOf(here).filter((id) => !closing.includes(id));
		if (closing.length > 0) this.#page.close(closing);
		this.#known = { ids: left, front: this.#known?.front ?? null };

		const missing = tabs.map(({ id }) => id).filter((id) => !left.includes(id) && this.#page.canOpen(id));
		// At the chat, a tab that opens covers the one in front, and what was typed there is gone.
		const wouldCover = here.visible.some((id) => id !== front && here.isWrittenIn(id));
		if (missing.length > 0 && wouldCover && here.at === undefined && !here.phone) return "waits";
		// The front one last: at the chat, each tab that opens comes before the others.
		const opening = [...missing.filter((id) => id !== front), ...missing.filter((id) => id === front)];
		for (const id of opening) this.#page.open(id, { focus: false });
		// What could be seen stays in sight, before it is ever drawn otherwise: the new tabs wait behind it, marked as new.
		const reading = this.#readingInstead({ front, frontBy }, here);
		const staying = front === null || !missing.includes(front) ? here.visible.filter((id) => left.includes(id)) : [];
		if (missing.length > 0) {
			for (const id of reading === undefined ? staying : [reading]) this.#page.reveal(id);
		}
		this.#known = { ids: [...left, ...missing], front: this.#known.front };
		return closing.length + missing.length > 0 ? "changes" : "nothing";
	}

	/** Brings the front tab forward where it is behind, once per revision. Answers whether it did. */
	#bringsForward({ revision, front, frontBy }: Arrangement, here: Here): boolean {
		if (this.#broughtFor === revision) return false;
		this.#broughtFor = revision;
		if (front === null || here.phone || here.visible.includes(front)) return false;
		if (this.#readingInstead({ front, frontBy }, here) !== undefined) return false;
		if (!idsOf(here).includes(front) || !this.#page.canOpen(front)) return false;
		if (here.visible.some((id) => here.isWrittenIn(id))) return false;
		if (here.at === undefined) return this.#page.reveal(front);
		this.#page.open(front, { focus: true });
		this.#wentTo = front;
		return true;
	}

	/** The preview the person is reading, where nothing that came by itself may cover it. */
	#readingInstead({ front, frontBy }: Pick<Arrangement, "front" | "frontBy">, { preview }: Here): string | undefined {
		return frontBy === "itself" && front !== this.#cameMeanwhile ? preview : undefined;
	}

	/** The tab in front here. At the chat on a phone none can be seen: the one before stays it. */
	#frontOf({ at, visible }: Here): string | null {
		const before = this.#known?.front ?? null;
		if (at !== undefined && visible.includes(at)) return at;
		if (before !== null && (visible.includes(before) || this.#away.includes(before))) return before;
		return visible[0] ?? before;
	}

	/** Sends `change`; where it doesn't arrive, all is as `before` and the next step finds it again. */
	#send(change: Change, before: Known | undefined, made?: (revision: number) => void): void {
		this.#sending = true;
		this.#page.change(change).then(
			(revision) => {
				this.#sending = false;
				this.#answered = revision;
				made?.(revision);
				this.#page.again(0);
			},
			() => {
				this.#sending = false;
				this.#known = before;
				this.#page.again(LOOKS_AGAIN_MS);
			},
		);
	}

	#show({ revision, front }: Arrangement, here: Here, waits: boolean): void {
		const isSeen = front !== null && here.visible.includes(front);
		const isElsewhere = front !== null && !idsOf(here).includes(front) && !this.#page.canOpen(front);
		const view: PageView = {
			revision,
			phone: here.phone,
			touch: here.touch,
			width: here.width,
			visible: [...here.visible],
			writingIn: (isSeen ? undefined : here.visible.find((id) => here.isWrittenIn(id))) ?? null,
			front: waits ? "waits" : isElsewhere ? "elsewhere" : "open",
			kept: [...this.#kept],
		};
		const told = JSON.stringify(view);
		if (told === this.#told) return;
		this.#told = told;
		this.#page.show(view).catch(() => {
			this.#told = "";
			this.#page.again(LOOKS_AGAIN_MS);
		});
	}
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
