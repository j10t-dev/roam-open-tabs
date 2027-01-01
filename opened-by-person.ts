/** Each tab open beside a chat, by its pane: whether the person opened it themselves. */
export type OpenedByPerson = Readonly<Record<string, boolean>>;

/**
 * `known` brought up to `tabs`. Roam opens what an agent shows without showing it yet (`unseen`), and what a person
 * opens at once, so a tab's first look tells them apart. `known` is `null` for a chat never looked at on this device:
 * who opened the tabs it has can't be told, and none counts as the person's.
 */
export function openedByPerson(
	known: OpenedByPerson | null,
	tabs: readonly { readonly pane: string; readonly unseen: boolean }[],
): OpenedByPerson {
	return Object.fromEntries(tabs.map(({ pane, unseen }) => [pane, known === null ? false : (known[pane] ?? !unseen)]));
}
