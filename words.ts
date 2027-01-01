// What the agents' tools answer: where each tab really is, and a sentence for the person that is true.

import { arr, bool, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";
import { type Arrangement, type Tab, TabId } from "./arrangement.ts";
import type { PageView, Stays } from "./contract.ts";

/** What came of an agent's change, or of its look at the chat. */
export type Outcome = {
	readonly arrangement: Arrangement;
	/** What each page that has the chat open shows now. */
	readonly pages: readonly PageView[];
	/** How many such pages didn't answer in time. */
	readonly silent: number;
	/** How many such pages haven't this plugin's half yet. */
	readonly notLoaded: number;
	readonly closed: readonly Tab[];
	readonly kept: readonly { readonly id: string; readonly why: Stays }[];
};

export const Answer = obj({
	tabs: arr(obj({ id: TabId, name: str(), inFront: bool(), openedBy: oneOf("agent", "person") })),
	kept: arr(obj({ id: TabId, name: str(), why: str() })),
	say: str(),
});

const WHY: Record<Stays, string> = {
	"opened-by-person": "The person opened it themselves.",
	"being-written-in": "The person is writing in it.",
	"not-open": "It isn't open, as far as is known. A device that still has it closes it.",
};

export function answerOf(outcome: Outcome): Static<typeof Answer> {
	const { arrangement, pages, kept } = outcome;
	return {
		tabs: arrangement.tabs.map(({ id, name, by }) => ({
			id,
			name,
			inFront: pages.some(({ visible }) => visible.includes(id)),
			openedBy: by,
		})),
		kept: kept.map(({ id, why }) => ({ id, name: nameIn(arrangement, id), why: WHY[why] })),
		say: [...whereFrontIs(outcome), ...whatClosed(outcome)].join(" "),
	};
}

function whereFrontIs({ arrangement, pages, silent, notLoaded }: Outcome): readonly string[] {
	if (arrangement.front === null) return ["Nothing is open beside this chat."];
	const { front } = arrangement;
	const tab = quoted(arrangement, front);
	const said: string[] = [];
	if (notLoaded > 0) said.push("A page with this chat has to be reloaded before it follows. Ask them to reload it.");
	const places = placesOf(pages);
	const showing = places.filter((_, at) => pages[at]?.visible.includes(front));
	if (showing.length > 0) said.push(`${tab} is in front ${showing.join(" and ")}.`);
	for (const [at, page] of pages.entries()) {
		if (page.visible.includes(front)) continue;
		const there = capital(places[at] ?? "");
		if (page.front === "elsewhere") {
			said.push(pages.length === 1 ? `${tab} can't be shown ${places[at]}.` : `${there} ${tab} can't be shown now.`);
			continue;
		}
		if (page.phone) {
			const [other] = page.visible;
			const shows = other === undefined ? "the chat stays" : `${quoted(arrangement, other)} is`;
			said.push(`${there} ${shows} in front: ${tab} is one tap away, in the row above it.`);
			continue;
		}
		const subject = pages.length === 1 ? tab : `${there} ${tab}`;
		const writing = page.writingIn === null ? undefined : quoted(arrangement, page.writingIn);
		if (page.front === "waits") {
			said.push(`${subject} comes to the front once they have finished writing in ${writing ?? "another tab"}.`);
			continue;
		}
		const why = writing === undefined ? "" : `: they are writing in ${writing}`;
		said.push(`${subject} is open but not in front${why}. It is one press away, in the row of tabs beside the chat.`);
	}
	if (silent > 0) said.push(`A page with this chat is asleep: ${tab} will be in front there when it wakes.`);
	if (pages.length + silent + notLoaded === 0) {
		said.push(
			`Nobody has this chat open now. ${tab} will be in front when they open it; on a phone it is one tap away, in the row above the chat.`,
		);
	}
	return said;
}

/** Where each of `pages` is, in words for the person: told from the others when there are several. */
function placesOf(pages: readonly PageView[]): readonly string[] {
	const [only] = pages;
	if (pages.length === 1 && only !== undefined) {
		if (only.phone && only.touch) return ["on the phone they have open"];
		return [only.phone ? "in the small window they have open" : "on the page they have open now"];
	}
	const windows = pages.filter(({ touch }) => !touch).map(({ width }) => width);
	const nameOf = ({ phone, touch, width }: PageView): string => {
		if (touch) return phone ? "phone" : "tablet";
		if (windows.length === 1) return "computer";
		if (windows.length > 2 || windows[0] === windows[1]) return "window";
		return width === Math.max(...windows) ? "big window" : "small window";
	};
	const names = pages.map(nameOf);
	return names.map((name, at) => {
		const which =
			names.indexOf(name) === names.lastIndexOf(name) ? "the" : names.indexOf(name) === at ? "one" : "another";
		return `${name.endsWith("window") ? "in" : "on"} ${which} ${name}`;
	});
}

function capital(words: string): string {
	return words.charAt(0).toUpperCase() + words.slice(1);
}

function whatClosed({ arrangement, pages, closed, kept }: Outcome): readonly string[] {
	const names = closed.map(({ name }) => `"${name}"`).join(", ");
	const staying = kept.filter(({ why }) => why !== "not-open").map(({ id }) => quoted(arrangement, id));
	return [
		...(closed.length === 0 ? [] : [`${pages.length > 0 ? "Closed" : "Gone when they open it"}: ${names}.`]),
		...(staying.length === 0 ? [] : [`Still open: ${staying.join(", ")}.`]),
	];
}

function quoted(arrangement: Arrangement, id: string): string {
	return `"${nameIn(arrangement, id)}"`;
}

function nameIn({ tabs }: Arrangement, id: string): string {
	return tabs.find((tab) => tab.id === id)?.name ?? id;
}
