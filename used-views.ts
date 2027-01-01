// Which of a chat's views a person uses, as far as the page can tell: they scroll or press in it. What is inside a frame,
// as an HTML widget is, can't be seen: there the pointer resting on it says that they are at it.

import { useEffect, useRef, useState } from "react";

/** How long the pointer rests on a frame before its view counts as used: longer than passing over it takes. */
const RESTS_MS = 1200;

/** Notes the views used in the chat's `frame`, by pane, and calls `onUse`. Answers what takes the notes so far. */
export function useUsedViews(frame: () => Element | null, onUse: () => void): () => readonly string[] {
	const used = useRef(new Set<string>());
	const latest = useRef({ frame, onUse });
	useEffect(() => {
		latest.current = { frame, onUse };
	});
	useEffect(() => {
		let resting: ReturnType<typeof setTimeout> | undefined;
		const note = (target: EventTarget | null): void => {
			const view = target instanceof Element ? target.closest("[data-coding-view]") : null;
			const pane = view?.getAttribute("data-coding-view");
			if (!view || !pane || used.current.has(pane) || latest.current.frame()?.contains(view) !== true) return;
			used.current.add(pane);
			latest.current.onUse();
		};
		const onUse = ({ target }: Event): void => note(target);
		const onOver = ({ target }: Event): void => {
			clearTimeout(resting);
			if (target instanceof HTMLIFrameElement) resting = setTimeout(() => note(target), RESTS_MS);
		};
		const options = { capture: true, passive: true };
		document.addEventListener("wheel", onUse, options);
		document.addEventListener("pointerdown", onUse, options);
		document.addEventListener("pointerover", onOver, options);
		return () => {
			clearTimeout(resting);
			document.removeEventListener("wheel", onUse, options);
			document.removeEventListener("pointerdown", onUse, options);
			document.removeEventListener("pointerover", onOver, options);
		};
	}, []);
	const [take] = useState(() => () => {
		const taken = [...used.current];
		used.current.clear();
		return taken;
	});
	return take;
}
