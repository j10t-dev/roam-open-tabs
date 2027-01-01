// What the agents' tools answer, from what the pages said they had open.

import { arr, bool, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { type PageTab, type Stays, TabId } from "./contract.ts";

/** What the pages that show the chat answered. */
export type PagesTabs = {
	/** The tabs of each page that answered. */
	readonly pages: readonly (readonly PageTab[])[];
	/** How many pages didn't answer in time. */
	readonly silent: number;
	/** How many pages haven't this plugin's half yet. */
	readonly notLoaded: number;
	/** With no page to ask: the tabs when one last showed the chat, `null` if that isn't known. */
	readonly last: readonly PageTab[] | null;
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
	closesLater: opt(arr(obj({ id: TabId, name: opt(str()) }))),
	kept: arr(obj({ id: TabId, name: opt(str()), why: str() })),
	stillOpen: arr(NamedTab),
	note,
});
type CloseResult = Static<typeof CloseResult>;

const WHY: Record<Stays, string> = {
	"opened-by-person": "The person opened it themselves.",
	"being-written-in": "The person is writing in it.",
};
const NO_PAGE = "No page shows this chat now";

/** Every tab open on any page, once; with no page, what was open when one last showed the chat. */
export function listResult(answers: PagesTabs): Static<typeof ListResult> {
	const tabs = isNobodyThere(answers)
		? (answers.last ?? []).map(({ inFront: _, ...tab }) => ({ ...tab, inFront: false }))
		: answers.pages.flat();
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
		...noted(whoDidNotAnswer(answers), isNobodyThere(answers) && answers.notLoaded === 0 ? whatIsKnown(answers) : ""),
	};
}

function whatIsKnown({ last }: PagesTabs): string {
	return last === null
		? `${NO_PAGE}, and what is open beside it isn't known. You can close tabs by their ids: they go as soon as the person is back.`
		: `${NO_PAGE}. This was open when one last did; what you close goes as soon as the person is back.`;
}

/** What became of the tabs `ids`, closed wherever they were open or kept and why, and what is open after that. */
export function closeResult(ids: readonly string[], answers: PagesTabs): CloseResult {
	return isNobodyThere(answers) ? closesLaterResult(ids, answers) : closedResult(ids, answers);
}

function closedResult(ids: readonly string[], answers: PagesTabs): CloseResult {
	const tabs = answers.pages.flat();
	const closed: NamedTab[] = [];
	const kept: CloseResult["kept"] = [];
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
			kept.push({ id, why: answers.silent > 0 ? "No page that answered has it open." : "It isn't open." });
		}
	}
	return { closed, kept, stillOpen: openAfter(ids, tabs), ...noted(whoDidNotAnswer(answers)) };
}

function closesLaterResult(ids: readonly string[], answers: PagesTabs): CloseResult {
	const tabs = answers.last ?? [];
	const closesLater: NonNullable<CloseResult["closesLater"]> = [];
	const kept: CloseResult["kept"] = [];
	for (const id of new Set(ids)) {
		const tab = tabs.find((each) => each.id === id);
		if (tab?.stays !== undefined) kept.push({ id, name: tab.name, why: WHY[tab.stays] });
		else closesLater.push({ id, ...(tab === undefined ? {} : { name: tab.name }) });
	}
	const nobody = answers.notLoaded === 0 ? `${NO_PAGE}.` : "";
	const when = answers.notLoaded === 0 ? "as soon as the person is back" : "then";
	const later = closesLater.length === 0 ? "" : `What is in closesLater goes ${when}.`;
	return {
		closed: [],
		closesLater,
		kept,
		stillOpen: openAfter(ids, tabs),
		...noted(whoDidNotAnswer(answers), nobody, later),
	};
}

function isNobodyThere({ pages, silent }: PagesTabs): boolean {
	return pages.length + silent === 0;
}

function openAfter(closing: readonly string[], tabs: readonly PageTab[]): NamedTab[] {
	const left = tabs.filter((tab) => tab.stays !== undefined || !closing.includes(tab.id));
	return [...new Map(left.map(({ id, name }) => [id, { id, name }])).values()];
}

function whoDidNotAnswer({ silent, notLoaded }: PagesTabs): string {
	const show = notLoaded === 1 ? "1 page shows" : `${notLoaded} pages show`;
	const reload = `${show} this chat but can't list or close its tabs yet. Ask the person to reload the page.`;
	const unknown = `${silent} of the pages that show this chat didn't answer: what they have open isn't known, and may be open still.`;
	return [notLoaded > 0 ? reload : "", silent > 0 ? unknown : ""].filter(Boolean).join(" ");
}

function noted(...notes: readonly string[]): { note?: string } {
	const said = notes.filter(Boolean).join(" ");
	return said === "" ? {} : { note: said };
}
