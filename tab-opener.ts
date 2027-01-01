import type { ThingId } from "@earendil-works/pi-roam/v1";
import type { SidePartToken } from "@earendil-works/pi-roam/v1/web";
import type { SessionPart, SessionSide } from "@earendil-works/pi-roam/v1/web/transcript";

type Opener = (side: SessionSide, options: { readonly focus: boolean }) => void;

/**
 * Opens tab `id` in a chat: a thing by its id; one of Roam's own views by its part's name, and by the one word that
 * says which (a terminal). `undefined` for a view that needs more, as an open file does, or whose plugin isn't here.
 */
export function openerOf(id: string, parts: readonly SessionPart[]): Opener | undefined {
	if (!id.startsWith("side:")) return (side, options) => side.open(id as ThingId, options);
	const [name, ...piece] = wordsOf(id);
	const entry = parts.find((each) => each.slot === "side" && each.part === name);
	if (entry?.slot !== "side" || piece.length > 1) return undefined;
	const [value] = piece;
	if (value !== undefined && !isWord(entry.pieceOf, value)) return undefined;
	// Cast: a token is its part's name, as Roam's own `shown-things.ts` makes it.
	return (side, options) => side.open({ part: name } as SidePartToken<string>, value, options);
}

/** Whether a plugin that is here now draws tab `id`. Things have their own page always. */
export function isDrawn(id: string, parts: readonly SessionPart[]): boolean {
	return !id.startsWith("side:") || parts.some((each) => each.slot === "side" && each.part === wordsOf(id)[0]);
}

/** Roam names its own views `side:<part>`, or `side:<part>/<piece…>` where each piece has a tab. */
function wordsOf(id: string): readonly [string, ...string[]] {
	const [name = "", ...piece] = id.slice("side:".length).split("/").map(decodeURIComponent);
	return [name, ...piece];
}

/** Whether the view's own address for `value` is that one word. */
function isWord(pieceOf: (value: unknown) => readonly string[], value: string): boolean {
	try {
		const piece = pieceOf(value);
		return piece.length === 1 && piece[0] === value;
	} catch {
		return false;
	}
}
