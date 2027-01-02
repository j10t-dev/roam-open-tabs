// Each chat's arrangement on the server: one stored row, changed by the chat's agent and by what people do on its pages,
// and followed by every page that has the chat open. What those pages show now is only known while they are there.

import {
	allow,
	arr,
	bool,
	type Ctx,
	constant,
	contribute,
	deny,
	eq,
	evolveTable,
	type FacetHost,
	int,
	type JsonValue,
	json,
	map,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	type ThingId,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { Arrangement, Change, changed, TabId, UNKNOWN, withoutShown } from "./arrangement.ts";
import { Chat, ChatPage, Named, NamedInChat, PageView, Question, type Stays } from "./contract.ts";
import { openTabsPlugin } from "./plugin.ts";
import { Questions, serveQuestions } from "./questions.ts";
import { thingOf } from "./things.ts";
import { withOneYourMove } from "./your-move.ts";

/** How long a page may take to follow, asleep on a phone for one, before the agent is told that it didn't. */
const WAIT_MS = 3000;

const ids = arr(str({ min: 1 }));
const oldTab = { id: str({ min: 1 }), name: str(), by: oneOf("agent", "person") };
/** What every version stored alike, in the order it did. */
const opened = <T extends Parameters<typeof obj>[0]>(tab: T) => ({
	revision: int({ min: 0 }),
	tabs: arr(obj(tab)),
	front: nullable(str({ min: 1 })),
});
const frontBy = oneOf("agent", "person", "itself");

/** Version 1 knew only whether any page had been there, not what was closed. */
const ArrangementV1 = obj({ ...opened(oldTab), joined: bool() });
/** Version 2 knew what was closed, not by whom, nor who put the front one there. */
const ArrangementV2 = obj({ ...opened(oldTab), closed: ids });
/** Version 3 knew no front one that came by itself. It ran only while 0.3.0 was being made. */
const ArrangementV3 = obj({ ...opened(oldTab), frontBy: oneOf("agent", "person"), closed: ids, dismissed: ids });
/** Version 4 didn't know which tabs a person had touched. */
const ArrangementV4 = obj({ ...opened(oldTab), frontBy, closed: ids, dismissed: ids });
/** Version 5 didn't know what went with its question. It ran only while 0.4.0 was being made. */
const ArrangementV5 = obj({ ...opened({ ...oldTab, touched: opt(bool()) }), frontBy, closed: ids, dismissed: ids });

export const ArrangementsV1 = openTabsPlugin.table("chats", {
	version: 1,
	columns: { session: SessionId, arrangement: json(ArrangementV1, { version: 1 }) },
	key: ["session"],
});
export const ArrangementsV2 = evolveTable(ArrangementsV1, (table) =>
	table.json("arrangement", json(ArrangementV2, { version: 2, migrate: completed })),
);
export const ArrangementsV3 = evolveTable(ArrangementsV2, (table) =>
	table.json("arrangement", json(ArrangementV3, { version: 3, migrate: completed })),
);
export const ArrangementsV4 = evolveTable(ArrangementsV3, (table) =>
	table.json("arrangement", json(ArrangementV4, { version: 4, migrate: completed })),
);
export const ArrangementsV5 = evolveTable(ArrangementsV4, (table) =>
	table.json("arrangement", json(ArrangementV5, { version: 5, migrate: completed })),
);
const Arrangements = evolveTable(ArrangementsV5, (table) =>
	table.json("arrangement", json(Arrangement, { version: 6, migrate: completed })),
);

/**
 * What an earlier version stored, with what it didn't know yet. Who chose the front one then isn't known: it stays where
 * it is, as if the person had.
 */
function completed(before: JsonValue) {
	// Cast: one of the versions stored it, checked against its schema; each only added to the one before.
	const { joined: _, ...kept } = before as Static<typeof ArrangementV3> & { readonly joined?: boolean };
	return { ...{ frontBy: "person" as const, closed: [], dismissed: [], over: [] }, ...kept };
}

/** What each answer named. */
const Answers = openTabsPlugin.table("answers", {
	version: 1,
	columns: { session: SessionId, answer: str(), at: int(), named: json(arr(Named), { version: 1 }) },
	key: ["session", "answer"],
	indexes: { by_time: ["session", "at"] },
});
/** How many of a chat's latest answers keep their row of tabs. */
const ANSWERS_MAX = 200;
/** How many chats' tabs are looked through for a name. */
const CHATS_MAX = 500;

/** What each open question shows. */
const Asked = openTabsPlugin.table("asked", {
	version: 1,
	columns: { question: Question, session: SessionId, shows: json(arr(TabId), { version: 1 }) },
	key: ["question"],
	indexes: { by_session: ["session"] },
});
/** How many open questions are followed. */
const QUESTIONS_MAX = 500;

const Row = obj({ session: SessionId, arrangement: Arrangement });
const OfChat = obj({ session: SessionId });
const AskedRow = obj({ question: Question, session: SessionId, shows: arr(TabId) });
const AnswerRow = obj({ answer: str(), named: arr(Named) });

/** The stored arrangements. It asks nobody who they are: `Chat` and `ChatPage` admit whoever changes one. */
export const ArrangementStore = openTabsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		of: queries(Row, { chat: OfChat }),
		answers: queries(AnswerRow, { chat: OfChat }),
		keepNamed: method(obj({ session: SessionId, answer: str(), named: arr(Named) })),
		elsewhere: method(OfChat, arr(obj({ id: TabId, name: str() }))),
		/** `isWatched`: whether anybody has the chat open. */
		change: method(
			obj({ session: SessionId, change: Change, isWatched: bool() }),
			obj({ before: Arrangement, after: Arrangement }),
		),
		asked: queries(AskedRow, { all: obj({}) }),
		keepAsked: method(AskedRow),
		/** Adds to what `question` shows, where it is still open. */
		alsoShows: method(obj({ question: Question, shows: arr(TabId) })),
		/** `question` is over: closes what it showed, where nobody touched it and no other open question shows it. */
		settle: method(obj({ question: Question })),
		forget: method(OfChat),
	},
});

/** What each open page shows, by page. In memory: a page that is there tells it again. */
const ShownViews = openTabsPlugin.local("shown-views", {
	version: 1,
	params: {},
	members: { byPage: map(PageView), show: method(obj({ page: str(), view: PageView })) },
});

/** Serves `ArrangementStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ArrangementStore, (_params, self) => {
		const table = self.table(Arrangements);
		const answers = self.table(Answers);
		const asked = self.table(Asked);
		const update = (
			session: SessionId,
			next: (before: Arrangement) => Arrangement,
			ctx: Ctx<PiRoamPrincipal>,
		): Promise<{ before: Arrangement; after: Arrangement }> =>
			self.tx(async (tx) => {
				const before = (await tx.get(table, { session }))?.arrangement ?? UNKNOWN;
				const after = next(before);
				if (after !== before) tx.put(table, { session, arrangement: after });
				return { before, after };
			}, ctx);
		return {
			of: self.queries(
				table,
				{ map: (row) => row, reads: ["session", "arrangement"] },
				{
					chat: ({ session }: { session: SessionId }) =>
						query(Arrangements).where((row) => eq(row.session, session)),
				},
			),
			change: ({ session, change, isWatched }, ctx) =>
				update(session, (before) => changed(before, change, { isWatched }), ctx),
			answers: self.queries(
				answers,
				{ map: ({ answer, named }) => ({ answer, named }), reads: ["answer", "named"] },
				{
					chat: ({ session }: { session: SessionId }) =>
						query(Answers)
							.where((row) => eq(row.session, session))
							.orderBy((row) => row.at, "desc"),
				},
			),
			keepNamed: ({ session, answer, named }, ctx) =>
				self.tx((tx) => {
					tx.put(answers, { session, answer, at: Date.now(), named });
					return null;
				}, ctx),
			elsewhere: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const chats = await tx.page(
						table,
						query(Arrangements).orderBy((row) => row.session, "desc"),
						CHATS_MAX,
					);
					return chats.items
						.filter((chat) => chat.session !== session)
						.flatMap(({ arrangement }) => arrangement.tabs.map(({ id, name }) => ({ id, name })));
				}, ctx),
			asked: self.queries(
				asked,
				{ map: (row) => row, reads: ["question", "session", "shows"] },
				{ all: (_all: object) => query(Asked).orderBy((row) => row.question, "desc") },
			),
			keepAsked: (row, ctx) =>
				self.tx((tx) => {
					tx.put(asked, row);
					return null;
				}, ctx),
			alsoShows: ({ question, shows }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(asked, { question });
					if (row !== undefined) tx.put(asked, { ...row, shows: [...new Set([...row.shows, ...shows])] });
					return null;
				}, ctx),
			settle: ({ question }, ctx) =>
				self.tx(async (tx) => {
					const over = await tx.get(asked, { question });
					if (over === undefined) return null;
					tx.delete(asked, { question });
					const all = await tx.page(
						asked,
						query(Asked).orderBy((row) => row.question, "desc"),
						QUESTIONS_MAX,
					);
					const others = all.items.filter((each) => each.question !== question).flatMap(({ shows }) => shows);
					const shown = over.shows.filter((id) => !others.includes(id));
					const chats = await tx.page(
						table,
						query(Arrangements).orderBy((row) => row.session, "desc"),
						CHATS_MAX,
					);
					for (const { session, arrangement } of chats.items) {
						const after = withoutShown(arrangement, shown);
						if (after !== arrangement) tx.put(table, { session, arrangement: after });
					}
					return null;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx((tx) => {
					tx.delete(table, { session });
					tx.deleteWhere(answers, (row) => eq(row.session, session));
					tx.deleteWhere(asked, (row) => eq(row.session, session));
					return null;
				}, ctx),
		};
	});
}

/** Serves each chat's arrangement to its agent (`Chat`) and its pages (`ChatPage`) on `host`. */
export function serveChats(host: FacetHost<PiRoamPrincipal>): void {
	serveStore(host);
	serveQuestions(host);

	host.serve(ShownViews, (_params, self) => {
		const byPage = self.writable<Readonly<Record<string, PageView>>>({});
		const pages = host.references(ChatPage);
		return {
			byPage: self.derive([byPage], ([now]) => now),
			show: async ({ page, view }) => {
				const there = Object.entries(byPage.value).filter(([each]) =>
					pages.value.some(({ params }) => params.page === each),
				);
				byPage.set({ ...Object.fromEntries(there), [page]: view });
				return null;
			},
		};
	});

	host.serve(
		Chat,
		({ session }, _principal, _admitted, self) => {
			const store = self.get(ArrangementStore, {});
			const stored = self.liveQuery(store.of.chat, { session }, { first: 1 });
			const pages = self.derive([host.references(ChatPage), self.get(ShownViews, {}).byPage], ([held, byPage]) =>
				held.filter(({ params }) => params.session === session).map(({ params }) => byPage[params.page]),
			);
			// Every page that shows a chat holds its `SessionPresence`, with this plugin's half or without.
			const open = self.derive(
				[host.references(SessionPresence)],
				([held]) => held.filter(({ params }) => params.session === session).length,
			);
			return {
				arrangement: self.derive([stored], ([now]) => arrangementIn(now)),
				change: async (asked, ctx) => {
					const change = await withOneYourMove(asked, arrangementIn(stored.value), session, ctx);
					await store.change({ session, change, isWatched: open.value > 0 }, ctx);
					return null;
				},
				keepNamed: async (kept, ctx) => store.keepNamed({ session, ...kept }, ctx),
				asked: (shown, ctx) => store.keepAsked({ session, ...shown }, ctx),
				alsoShows: (shown, ctx) => store.alsoShows(shown, ctx),
				elsewhere: (_nothing, ctx) => store.elsewhere({ session }, ctx),
				arrange: async (asked, ctx) => {
					const now = arrangementIn(stored.value);
					const change = isLook(asked) ? asked : await withOneYourMove(asked, now, session, ctx);
					const kept = (change.close ?? []).flatMap((id): { id: string; why: Stays }[] => {
						const tab = now.tabs.find((each) => each.id === id);
						if (tab === undefined) return [{ id, why: "not-open" }];
						return tab.by === "person" ? [{ id, why: "opened-by-person" }] : [];
					});
					// One that isn't open is closed all the same: a device that hasn't been here may have it.
					const close = (change.close ?? []).filter(
						(id) => !kept.some((each) => each.id === id && each.why === "opened-by-person"),
					);
					const looks = isLook({ ...change, close });
					const { before, after } = looks
						? { before: now, after: now }
						: await store.change({ session, change: { ...change, close }, isWatched: open.value > 0 }, ctx);
					const followed = (view: PageView | undefined): view is PageView =>
						view !== undefined && view.revision >= after.revision;
					await until(
						pages,
						(each) => each.every(followed),
						withAbortSignal(AbortSignal.timeout(WAIT_MS), ctx),
					).catch(() => ctx.abortSignal?.throwIfAborted());
					const views = pages.value.filter(followed);
					const writing = views.flatMap((view) => view.kept).filter((id) => close.includes(id));
					const arrangement = writing.length === 0 ? after : arrangementIn(stored.value);
					return {
						arrangement,
						pages: views,
						silent: pages.value.length - views.length,
						notLoaded: Math.max(0, open.value - pages.value.length),
						closed: before.tabs.filter(({ id }) => close.includes(id) && !writing.includes(id)),
						kept: [...kept, ...writing.map((id) => ({ id, why: "being-written-in" as const }))],
					};
				},
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("open-tabs: only a chat's own agent arranges it"),
				),
		},
	);

	host.serve(
		ChatPage,
		({ session, page }, _principal, _admitted, self) => {
			const store = self.get(ArrangementStore, {});
			const stored = self.liveQuery(store.of.chat, { session }, { first: 1 });
			const shown = self.get(ShownViews, {});
			return {
				arrangement: self.derive([stored], ([now]) => arrangementIn(now)),
				isTold: self.derive([shown.byPage], ([byPage]) => Object.hasOwn(byPage, page)),
				change: async (asked, ctx) => {
					const named = await withNames(asked, session, ctx);
					const change = await withOneYourMove(named, arrangementIn(stored.value), session, ctx);
					return (await store.change({ session, change, isWatched: true }, ctx)).after.revision;
				},
				show: (view, ctx) => shown.show({ page, view }, ctx),
			};
		},
		{
			// Who may write in the chat: a page that may only read it is left as it is.
			admit: ({ session }, principal, self) => {
				if (principal.kind !== "person") return constant(deny("open-tabs: a chat's page is a person's"));
				const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
				return self.derive([answer], ([given]) =>
					given?.ticks.includes("send") === true ? allow({}) : deny("open-tabs: you may not write in this chat"),
				);
			},
		},
	);

	host.serve(
		NamedInChat,
		({ session }, _principal, _admitted, self) => {
			const rows = self.liveQuery(self.get(ArrangementStore, {}).answers.chat, { session }, { first: ANSWERS_MAX });
			return { answers: self.derive([rows], ([now]) => [...now.rows]) };
		},
		{
			admit: ({ session }, principal, self) => {
				if (principal.kind !== "person") return constant(deny("open-tabs: an answer's tabs are for a page"));
				const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
				return self.derive([answer], ([given]) =>
					given?.ticks.includes("read") === true ? allow({}) : deny("open-tabs: you may not read this chat"),
				);
			},
		},
	);

	// Also while no chat is open: an answer from elsewhere closes what its question showed right then, not when an agent
	// has just shown it again.
	contribute(host, openTabsPlugin.id("follow-questions"), (self) => {
		self.get(Questions, {});
	});
	contribute(host, openTabsPlugin.id("forget"), (self) => {
		self.contribute(SessionRemoved, async (session, ctx) => {
			await (await ctx.get(ArrangementStore, {})).forget({ session }, ctx);
		});
	});
}

function arrangementIn({ rows }: { readonly rows: readonly { readonly arrangement: Arrangement }[] }): Arrangement {
	return rows[0]?.arrangement ?? UNKNOWN;
}

/** `change` with its things' own names: a page that has just opened one may still call it "Loading…". */
async function withNames(change: Change, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<Change> {
	if (change.open === undefined) return change;
	const named = change.open.map(async (tab) => {
		const thing = tab.id.startsWith("side:") ? undefined : await thingOf(tab.id as ThingId, session, ctx);
		return thing === undefined ? tab : { ...tab, name: thing.name };
	});
	return { ...change, open: await Promise.all(named) };
}

/** Whether an agent only asks how it is. */
function isLook({ open, close = [], front }: Change): boolean {
	return open === undefined && close.length === 0 && typeof front !== "string";
}
