// What earlier versions of the stored arrangements wrote, as the code of today reads it.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	type Facet,
	type Host,
	method,
	obj,
	openStore,
	type PiRoamPrincipal,
	Server,
	SessionId,
	sqliteBackend,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { changed } from "../arrangement.ts";
import {
	ArrangementStore,
	ArrangementsV1,
	ArrangementsV2,
	ArrangementsV3,
	ArrangementsV4,
	ArrangementsV5,
	serveStore,
} from "../chats.ts";
import { openTabsPlugin } from "../plugin.ts";

const SESSION = "01a2cf7f-3a81-7669-b659-f114063e179b" as SessionId;
const TRACKER = { id: "tracker", name: "Build tracker", by: "agent" } as const;
const LIST = { id: "side:list", name: "Your move", by: "person" } as const;

/** The store as an older version had it: the same object, over the table of then. */
const OldStore = openTabsPlugin.local("store", {
	version: 1,
	params: {},
	members: { put: method(obj({ session: SessionId, arrangement: unknown() })) },
});
const older = {
	1: ArrangementsV1,
	2: ArrangementsV2,
	3: ArrangementsV3,
	4: ArrangementsV4,
	5: ArrangementsV5,
} as const;
const oldFacet = (version: 1 | 2 | 3 | 4 | 5) =>
	defineFacet((host) => {
		host.serve(OldStore, (_params, self) => {
			const rows = self.table(older[version] as typeof ArrangementsV2);
			return {
				put: (row, ctx) =>
					self.tx((tx) => {
						tx.put(rows, row as never);
						return null;
					}, ctx),
			};
		});
	});

for (const [version, kept, read] of [
	[1, { joined: true }, { frontBy: "person", closed: [], dismissed: [], over: [] }],
	[2, { closed: ["old"] }, { frontBy: "person", closed: ["old"], dismissed: [], over: [] }],
	[
		3,
		{ frontBy: "agent", closed: ["old"], dismissed: ["old"] },
		{ frontBy: "agent", closed: ["old"], dismissed: ["old"], over: [] },
	],
	[
		4,
		{ frontBy: "itself", closed: [], dismissed: ["old"] },
		{ frontBy: "itself", closed: [], dismissed: ["old"], over: [] },
	],
	[
		5,
		{ frontBy: "itself", closed: ["old"], dismissed: [] },
		{ frontBy: "itself", closed: ["old"], dismissed: [], over: [] },
	],
] as const)
	it(`GIVEN a chat that version ${version} stored WHEN it is read THEN all of it is there, and it can be changed`, async () => {
		const folder = await mkdtemp(join(tmpdir(), "open-tabs-store-"));
		const path = join(folder, "store.db");
		try {
			const arrangement = { revision: 7, tabs: [TRACKER, LIST], front: "tracker", ...kept };
			await on(path, oldFacet(version), async (host) => {
				await (await host.get(OldStore, {}, context)).put({ session: SESSION, arrangement }, context);
			});

			await on(path, defineFacet(serveStore), async (host) => {
				const store = await host.get(ArrangementStore, {}, context);
				const { before, after } = await store.change(
					{ session: SESSION, change: { close: ["tracker"], by: "agent" }, isWatched: true },
					context,
				);

				assert.deepEqual(before, { revision: 7, tabs: [TRACKER, LIST], front: "tracker", ...read });
				assert.deepEqual(after, changed(before, { close: ["tracker"], by: "agent" }));
			});
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	});

/** A host on the store file at `path` with `facet` loaded, for `work`; closed after it. */
async function on(
	path: string,
	facet: Facet<PiRoamPrincipal>,
	work: (host: Host<PiRoamPrincipal>) => Promise<void>,
): Promise<void> {
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context);
	const host = createHost<PiRoamPrincipal>({
		address: Server(),
		principal: { kind: "server" },
		principalKey: callerKey,
		store,
		onError: (error) => assert.fail(error.kind),
	});
	try {
		await host.load([{ name: "open-tabs", facet }], context);
		await work(host);
	} finally {
		await host.close(context);
		await store.close(context);
	}
}
