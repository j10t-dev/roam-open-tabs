// Whether a person is writing in a part of the page, as far as the page can tell. Roam's own text editor draws inside a
// shadow root, where the page sees only the element around it: both rules look through it.

import { type RefObject, useEffect, useRef } from "react";

const TAKES_TEXT =
	"textarea, [contenteditable], iframe, input:not([type=checkbox], [type=radio], [type=range], [type=button])";

type Field = HTMLTextAreaElement | HTMLInputElement;

/** Fields a person typed in since the page opened, each with the element the page sees in its place. */
export type TypedFields = ReadonlyMap<Field, Node>;

/** The fields on the page that a person typed in while this was mounted. */
export function useTypedFields(): RefObject<TypedFields> {
	const typed = useRef(new Map<Field, Node>());
	useEffect(() => {
		const note = (event: Event): void => {
			const [field] = event.composedPath();
			if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)) return;
			// A box that is ticked says so here too, and always has a value.
			if (!field.matches(TAKES_TEXT)) return;
			for (const old of typed.current.keys()) if (!old.isConnected) typed.current.delete(old);
			if (event.target instanceof Node) typed.current.set(field, event.target);
		};
		document.addEventListener("input", note);
		return () => document.removeEventListener("input", note);
	}, []);
	return typed;
}

/**
 * Whether the cursor is in `view`, or a field there still holds what a person typed. What is inside a frame can't be
 * read: there only the cursor tells.
 */
export function isBeingWrittenIn(view: Element, typed: TypedFields): boolean {
	return hasCursor(view) || [...typed].some(([field, shown]) => view.contains(shown) && field.value !== "");
}

function hasCursor(view: Element): boolean {
	let focused = document.activeElement;
	if (focused === null || !view.contains(focused)) return false;
	while (focused.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
	return focused.matches(TAKES_TEXT);
}
