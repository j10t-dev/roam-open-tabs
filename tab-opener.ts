import type { ThingId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { SidePartToken } from "@earendil-works/pi-roam/v1/web";
import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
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
	if (entry?.slot !== "side") return undefined;
	if (name === FilePane.part) return fileOpener(piece, entry.pieceOf);
	if (piece.length > 1) return undefined;
	const [value] = piece;
	if (value !== undefined && !isWord(entry.pieceOf, value)) return undefined;
	// Cast: a token is its part's name, as Roam's own `shown-things.ts` makes it.
	return (side, options) => side.open({ part: name } as SidePartToken<string>, value, options);
}

/** The part that draws tab `id`; `undefined` for a thing, which always has its own page. */
export function partOf(id: string): string | undefined {
	return id.startsWith("side:") ? wordsOf(id)[0] : undefined;
}

/** Roam names its own views `side:<part>`, or `side:<part>/<piece…>` where each piece has a tab. */
function wordsOf(id: string): readonly [string, ...string[]] {
	const [name = "", ...piece] = id.slice("side:".length).split("/").map(decodeURIComponent);
	return [name, ...piece];
}

/** Opens a file's own tab, where its piece is the machine and the path's names. */
function fileOpener(piece: readonly string[], pieceOf: (value: unknown) => readonly string[]): Opener | undefined {
	const [machine, ...names] = piece;
	if (machine === undefined || names.length === 0) return undefined;
	// Cast: made from a piece that Roam's own address for it is checked against.
	const spot = { machine: machine as MachineId, path: `/${names.join("/")}` };
	const own = pieceOf(spot);
	if (own.length !== piece.length || own.some((each, at) => each !== piece[at])) return undefined;
	return (side, options) => side.open(FilePane, spot, options);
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
