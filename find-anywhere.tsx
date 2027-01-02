// What was made in any chat, in Roam's Search by its name. Roam's own sources list only what is in the place one is in
// or comes down to it, so a widget of another chat could be found only by remembering which chat that was.

import {
	bool,
	type FacetSelf,
	obj,
	PI_WORKSPACE,
	type SelectionRow,
	type Static,
	ThingId,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { defineMentionType, rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	CloseIcon,
	useAction,
	useErrorText,
	useKindIcon,
	useRegistry,
	useSelection,
	useTargetNames,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { MentionTypes, mentionType, type SourceProps } from "@earendil-works/pi-roam/v1/web/mentions";
import { useEffect, useMemo, useState } from "react";
import { MadeAnywhere } from "./contract.ts";
import { messages } from "./messages.ts";
import { openTabsPlugin } from "./plugin.ts";

const MadeSubject = obj({ workspace: WorkspaceId, thing: ThingId, isInChat: bool() });
const MadeMention = defineMentionType(openTabsPlugin.id("made"), MadeSubject);

/** Adds what was made anywhere to Search. The message box's `@` stays as it is. */
export function findAnywhere(self: FacetSelf): void {
	mentionType(self, MadeMention, {
		title: messages.message("madeAnywhere"),
		icon: CloseIcon,
		source: (props) => (props.purpose === "open" ? <Made {...props} /> : <Nothing {...props} />),
		open: ({ workspace, thing, isInChat }) =>
			isInChat
				? // The Coding app's own address for a chat with a thing beside it.
					{
						kind: "target",
						target: { kind: "workspace", workspace },
						to: { kind: "app", app: CodingApp, piece: ["~thing", thing] },
					}
				: { kind: "target", target: { kind: "thing", workspace, thing } },
	});
}

type Props = SourceProps<Static<typeof MadeSubject>>;

function Nothing({ query, report }: Props) {
	useEffect(() => report({ query, items: [], done: true }), [query, report]);
	return null;
}

function Made({ query, scope, report }: Props) {
	const made = useEveryRow(query);
	const isListedByRoam = useListedByRoam(scope.workspace);
	const iconOf = useKindIcon();
	const found = useMemo(
		() =>
			bestOf(
				made.rows.filter((row) => !isListedByRoam(row)),
				query,
			),
		[made.rows, isListedByRoam, query],
	);
	const places = useTargetNames({ workspaces: found.map(({ row }) => row.parent) });
	useEffect(() => {
		const items = found.flatMap(({ row, score }) => {
			const place = places.workspaces.get(row.parent);
			if (place === undefined) return [];
			return {
				key: row.row,
				subject: { workspace: row.parent, thing: row.row, isInChat: place.kind === SessionWorkspace.name },
				label: row.name,
				icon: iconOf(row.kind),
				score,
				hint: place.name,
			};
		});
		// Nothing before all of it: a better match that came late would change what Enter opens.
		const isDone = made.isWhole && !places.loading;
		report({
			query,
			items: isDone ? items : [],
			done: isDone,
			...(made.error === undefined ? {} : { error: made.error }),
		});
	}, [query, found, places, iconOf, made.isWhole, made.error, report]);
	return null;
}

const NO_ROWS: readonly SelectionRow<ThingId>[] = [];

/** Every row of the list, which comes a page at a time; `isWhole` once nothing more is to come. A new query tries a page that failed again. */
function useEveryRow(query: string) {
	const list = useSelection(MadeAnywhere, { workspace: PI_WORKSPACE, screen: openTabsPlugin.id("search") });
	const { overlap } = useAction();
	const [pageError, setPageError] = useState<string>();
	const errorText = useErrorText();
	const hasMore = list.kind === "ready" && list.moreAfter;
	const loaded = list.kind === "ready" ? list.rows.length : 0;
	const retriedFor = pageError === undefined ? undefined : query;
	// biome-ignore lint/correctness/useExhaustiveDependencies: once for each page that came in, and for each try again.
	useEffect(() => {
		if (list.kind !== "ready" || !hasMore) return;
		// It comes in before its call ends, so the next one overlaps it.
		void overlap(list.more).then((page) => setPageError(page.kind === "failed" ? page.error : undefined));
	}, [hasMore, loaded, retriedFor]);
	const error = list.kind === "failed" ? errorText(list.error) : pageError;
	return {
		rows: list.kind === "ready" ? list.rows : NO_ROWS,
		isWhole: error !== undefined || (list.kind !== "loading" && !hasMore),
		error,
	};
}

/** Whether Roam's own sources list a row already: a thing of this place, or one that comes down to it. */
function useListedByRoam(workspace: Props["scope"]["workspace"]): (row: SelectionRow<ThingId>) => boolean {
	const here = useThings(workspace);
	const types = useRegistry(MentionTypes);
	return useMemo(() => {
		const things = new Set(
			here.kind === "ready" ? here.rows.filter((row) => row.letIn && !row.hidden).map((row) => row.thing) : [],
		);
		return (row) => things.has(row.row) && types?.has(row.kind) === true;
	}, [here, types]);
}

/** Roam's score for a label with the words in it; below it only the letters are, in their order. */
const MATCH_MIN = 50;
/** As many as Roam takes from one source. */
const ITEMS_MAX = 20;

/** The rows whose name matches, the best first and the newest first among equals. */
function bestOf(rows: readonly SelectionRow<ThingId>[], query: string) {
	return (
		rows
			.map((row) => ({ row, score: rankLabel(query, row.name) }))
			.filter(({ score }) => score >= MATCH_MIN)
			.sort((a, b) => b.score - a.score)
			.slice(0, ITEMS_MAX)
			// Roam orders equal scores by name, so each is a little below the one before.
			.map(({ row, score }, at) => ({ row, score: score - at / 1000 }))
	);
}
