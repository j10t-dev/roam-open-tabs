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
	"not-open": "It isn't open.",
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
	const behind = pages.find(({ phone, visible }) => !phone && !visible.includes(front));
	const said: string[] = [];
	if (notLoaded > 0) said.push("A page with this chat has to be reloaded before it follows. Ask them to reload it.");
	if (pages.some(({ visible }) => visible.includes(front)))
		said.push(`${tab} is in front on the page they have open now.`);
	if (behind?.front === "elsewhere") {
		said.push(`${tab} only shows on the page where it was opened.`);
	} else if (behind?.front === "waits") {
		const where = behind.writingIn === null ? "another tab" : quoted(arrangement, behind.writingIn);
		said.push(`${tab} comes to the front once they have finished writing in ${where}.`);
	} else if (behind !== undefined) {
		const why = behind.writingIn === null ? "" : `: they are writing in ${quoted(arrangement, behind.writingIn)}`;
		said.push(`${tab} is open but not in front${why}. It is one press away, in the row of tabs beside the chat.`);
	}
	const onPhone = pages.find(({ phone, visible }) => phone && !visible.includes(front));
	if (onPhone !== undefined) {
		const [other] = onPhone.visible;
		const shows = other === undefined ? "the chat stays" : `${quoted(arrangement, other)} is`;
		said.push(`On the phone they have open ${shows} in front: ${tab} is one tap away, in the row above it.`);
	}
	if (silent > 0) said.push(`A page with this chat is asleep: ${tab} will be in front there when it wakes.`);
	if (pages.length + silent + notLoaded === 0) {
		said.push(
			`Nobody has this chat open now. ${tab} will be in front when they open it; on a phone it is one tap away, in the row above the chat.`,
		);
	}
	return said;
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
