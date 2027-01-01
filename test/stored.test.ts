// What version 1 of the stored arrangements wrote, as the code of today reads it.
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
import { ArrangementStore, ArrangementsV1, serveStore } from "../chats.ts";
import { openTabsPlugin } from "../plugin.ts";

const SESSION = "01a2cf7f-3a81-7669-b659-f114063e179b" as SessionId;
const TRACKER = { id: "tracker", name: "Build tracker", by: "agent" } as const;
const LIST = { id: "side:list", name: "Your move", by: "person" } as const;

/** The store as version 1 had it: the same object, over the table of then. */
const OldStore = openTabsPlugin.local("store", {
	version: 1,
	params: {},
	members: { put: method(obj({ session: SessionId, arrangement: unknown() })) },
});
const oldFacet = defineFacet((host) => {
	host.serve(OldStore, (_params, self) => {
		const rows = self.table(ArrangementsV1);
		return {
			put: (row, ctx) =>
				self.tx((tx) => {
					tx.put(rows, row as never);
					return null;
				}, ctx),
		};
	});
});

it("GIVEN a chat arranged before closed tabs were remembered WHEN it is read THEN all of it is there, and it can be changed", async () => {
	const folder = await mkdtemp(join(tmpdir(), "open-tabs-store-"));
	const path = join(folder, "store.db");
	try {
		const arrangement = { revision: 7, tabs: [TRACKER, LIST], front: "tracker", joined: true };
		await on(path, oldFacet, async (host) => {
			await (await host.get(OldStore, {}, context)).put({ session: SESSION, arrangement }, context);
		});

		await on(path, defineFacet(serveStore), async (host) => {
			const store = await host.get(ArrangementStore, {}, context);
			const { before, after } = await store.change({ session: SESSION, change: { close: ["tracker"] } }, context);

			assert.deepEqual(before, { revision: 7, tabs: [TRACKER, LIST], front: "tracker", closed: [] });
			assert.deepEqual(after, changed(before, { close: ["tracker"] }));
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
