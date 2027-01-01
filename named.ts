// What an answer names, read from its words by sure signs only: an id or a link, or the exact name of a thing the
// agent worked on, or one of this chat or another. What is unsure is left: a tab nobody spoke of is in the way.

/** A thing an answer may name. */
export type Nameable = {
	readonly id: string;
	readonly name: string;
	/**
	 * How it is known: `used` by the agent in this run, `closed` by it in this run, or only there, in this chat (`here`)
	 * or another (`elsewhere`).
	 */
	readonly known: "used" | "closed" | "here" | "elsewhere";
};

/** Names this short or this plain are everyday words: then only a mark says that the thing is meant. */
const TELLING_LENGTH = 8;
const WORD = /[\p{L}\p{N}_]/u;
/** What may stand right before and after a name that is marked as one. */
const MARKS = /^(?:\*\*|__|[*_"'“‘«`@[])$/u;

/** Those of `things` that `answer` names, in the order of its words, each once. */
export function namedIn<T extends Nameable>(answer: string, things: readonly T[]): readonly T[] {
	const text = answer.replaceAll(/```[\s\S]*?(?:```|$)/g, (block) => " ".repeat(block.length));
	const found: { readonly thing: T; readonly at: number }[] = [];
	for (const thing of things) {
		const at = text.indexOf(thing.id);
		if (at >= 0 && thing.known !== "closed") found.push({ thing, at });
	}
	// The longest first: "Bracket v2" is not "Bracket".
	let left = text;
	for (const name of [...new Set(things.map((each) => each.name))].sort((a, b) => b.length - a.length)) {
		const thing = meantBy(name, things);
		for (const at of placesOf(name, left)) {
			if (thing !== undefined && isMeant(thing, left, at)) found.push({ thing, at });
			left = left.slice(0, at) + " ".repeat(name.length) + left.slice(at + name.length);
		}
	}
	found.sort((a, b) => a.at - b.at);
	return [...new Map(found.map(({ thing }) => [thing.id, thing])).values()];
}

/** The one thing called `name`, the nearest first; none where several are as near, or the agent has just closed it. */
function meantBy<T extends Nameable>(name: string, things: readonly T[]): T | undefined {
	if (name.trim().length < 3) return undefined;
	for (const known of ["closed", "used", "here", "elsewhere"] as const) {
		const called = things.filter((each) => each.name === name && each.known === known);
		if (called.length > 0) return called.length === 1 && known !== "closed" ? called[0] : undefined;
	}
	return undefined;
}

function placesOf(name: string, text: string): readonly number[] {
	const places: number[] = [];
	for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) {
		const [before, after] = [text[at - 1] ?? " ", text[at + name.length] ?? " "];
		if (!WORD.test(before) && !WORD.test(after)) places.push(at);
	}
	return places;
}

function isMeant({ name, known }: Nameable, text: string, at: number): boolean {
	if (known === "used") return true;
	const isMarked = MARKS.test(text.slice(at - 2, at)) || MARKS.test(text[at - 1] ?? "");
	return isMarked || (name.length >= TELLING_LENGTH && /\s/.test(name.trim()));
}

const OPEN = /\b(?:opened|open|shown|visible|showing|in front)\b/i;
const BESIDE = /\b(?:beside|next to|to the side|on the side|in (?:the|a|its) (?:\w+ )?(?:tab|panel)|side panel)\b/i;
const NOT_SAID =
	/\b(?:not|never|can't|cannot|couldn't|isn't|aren't|won't|shall|should|could|would|will|want|if|unless|to open)\b|n't\b|\?\s*$/i;

/** Whether a sentence of `answer` says that something is open or shown beside the chat now. */
export function saysItIsOpen(answer: string): boolean {
	return answer
		.split(/(?<=[.!?])\s+|\n/)
		.some((said) => OPEN.test(said) && BESIDE.test(said) && !NOT_SAID.test(said) && !/open-/i.test(said));
}

/** The pictures a question shows, by the lines `picture: <id>` in it. */
export function picturesIn(question: string): readonly string[] {
	return [...question.matchAll(/^\s*picture:\s*([0-9a-f-]{36})\s*$/gim)].flatMap(([, id]) =>
		id === undefined ? [] : [id],
	);
}
