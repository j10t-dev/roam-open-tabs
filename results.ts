// What the agents' tools answer, from what the pages said they had open.

import { arr, bool, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { type PageTab, type Stays, TabId } from "./contract.ts";

/** The tabs of each page that answered, and how many that show the chat didn't, or haven't this plugin yet. */
export type PagesTabs = {
	readonly pages: readonly (readonly PageTab[])[];
	readonly silent: number;
	readonly notLoaded: number;
};

const note = opt(str());
export const ListResult = obj({
	tabs: arr(obj({ id: TabId, name: str(), inFront: bool(), stays: opt(str()) })),
	note,
});
const NamedTab = obj({ id: TabId, name: str() });
type NamedTab = Static<typeof NamedTab>;
export const CloseResult = obj({
	closed: arr(NamedTab),
	kept: arr(obj({ id: TabId, name: opt(str()), why: str() })),
	stillOpen: arr(NamedTab),
	note,
});

const WHY: Record<Stays, string> = {
	"opened-by-person": "The person opened it themselves.",
	"being-written-in": "The person is writing in it.",
};
const NO_PAGE = "No page shows this chat now.";

/** Every tab open on any page, once. */
export function listResult(answers: PagesTabs): Static<typeof ListResult> {
	const tabs = answers.pages.flat();
	const ids = [...new Set(tabs.map(({ id }) => id))];
	return {
		tabs: ids.map((id) => {
			const shown = tabs.filter((tab) => tab.id === id);
			const stays = shown.find((tab) => tab.stays !== undefined)?.stays;
			return {
				id,
				name: shown[0].name,
				inFront: shown.some(({ inFront }) => inFront),
				...(stays === undefined ? {} : { stays: WHY[stays] }),
			};
		}),
		...noteOf(answers),
	};
}

/** What became of the tabs `ids`, closed wherever they were open or kept and why, and what is open after that. */
export function closeResult(ids: readonly string[], answers: PagesTabs): Static<typeof CloseResult> {
	const tabs = answers.pages.flat();
	const left = tabs.filter((tab) => tab.stays !== undefined || !ids.includes(tab.id));
	const closed: NamedTab[] = [];
	const kept: Static<typeof CloseResult>["kept"] = [];
	for (const id of new Set(ids)) {
		const shown = tabs.filter((tab) => tab.id === id);
		const staying = shown.find(({ stays }) => stays !== undefined);
		if (staying?.stays !== undefined) {
			const closedElsewhere = shown.some(({ stays }) => stays === undefined);
			const where = closedElsewhere ? " That is on one page; it closed on another." : "";
			kept.push({ id, name: staying.name, why: `${WHY[staying.stays]}${where}` });
		} else if (shown.length > 0) {
			closed.push({ id, name: shown[0].name });
		} else {
			kept.push({ id, why: whyNotFound(answers) });
		}
	}
	const stillOpen = [...new Map(left.map(({ id, name }) => [id, { id, name }])).values()];
	return { closed, kept, stillOpen, ...noteOf(answers) };
}

function whyNotFound({ pages, silent, notLoaded }: PagesTabs): string {
	if (silent > 0) return "No page that answered has it open.";
	if (pages.length > 0) return "It isn't open.";
	return notLoaded > 0 ? "The page that shows this chat has to be reloaded first." : NO_PAGE;
}

function noteOf({ pages, silent, notLoaded }: PagesTabs): { note?: string } {
	const notes: string[] = [];
	if (notLoaded > 0) {
		const show = notLoaded === 1 ? "1 page shows" : `${notLoaded} pages show`;
		notes.push(`${show} this chat but can't list or close its tabs yet. Ask the person to reload the page.`);
	}
	if (silent > 0) {
		notes.push(
			`${silent} of the pages that show this chat didn't answer: what they have open isn't known, and may be open still.`,
		);
	}
	if (pages.length + silent + notLoaded === 0) {
		notes.push(`${NO_PAGE} What was open beside it is there again when the person comes back.`);
	}
	return notes.length === 0 ? {} : { note: notes.join(" ") };
}
