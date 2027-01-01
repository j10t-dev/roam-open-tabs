// Follows the questions agents raised that show something, and has what they showed closed once one is over: answered,
// withdrawn or run out. It runs while a chat or its page is held; Roam keeps a question's outcome for whoever asks later.

import {
	type Ctx,
	type FacetHost,
	type PiRoamPrincipal,
	type RequestId,
	reportError,
	sleep,
	until,
	untilAborted,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf } from "@earendil-works/pi-roam/v1/server";
import { ArrangementStore } from "./chats.ts";
import { openTabsPlugin } from "./plugin.ts";

/** The follower of all questions: holding it keeps it at work. */
export const Questions = openTabsPlugin.local("questions", { version: 1, params: {}, members: {} });

/** How long after a failure an outcome is asked for again. */
const RETRY_MS = 30_000;
/** How many questions are followed at once. */
const FOLLOWED_MAX = 500;

/** Serves `Questions` on `host`. */
export function serveQuestions(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Questions, (_params, self) => {
		const store = self.get(ArrangementStore, {});
		const asked = self.liveQuery(store.asked.all, {}, { first: FOLLOWED_MAX });
		const followed = new Set<RequestId>();
		let live: Ctx<PiRoamPrincipal> | undefined;
		const follow = async (question: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<void> => {
			const held = await ctx.get(RequestOutcomeOf, { request: question });
			try {
				await until(held.outcome, ({ kind }) => kind !== "open", ctx);
				await store.settle({ question }, ctx);
			} finally {
				held.release();
			}
		};
		const followToItsEnd = async (question: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<void> => {
			const isOver = (): boolean => ctx.abortSignal?.aborted === true;
			while (!isOver()) {
				try {
					return await follow(question, ctx);
				} catch (error) {
					if (isOver()) return;
					reportError(`open-tabs: question ${question}`, error, ctx);
					await sleep(RETRY_MS, ctx).catch(() => undefined);
				}
			}
		};
		const followNew = (): void => {
			if (live === undefined) return;
			for (const { question } of asked.value.rows) {
				if (followed.has(question)) continue;
				followed.add(question);
				void followToItsEnd(question, live).finally(() => followed.delete(question));
			}
		};
		self.on(asked, followNew);
		self.onLive(async (ctx) => {
			live = ctx;
			followNew();
			await untilAborted(ctx);
		});
		return {};
	});
}
