// Files an answer names that a person looks at: pictures, PDFs and pages, by their path in backticks, as agents are
// asked to write a file the person should open. A source file named in passing is no reason for a tab.

import { type Ctx, lastName, type PiRoamPrincipal, resolvedPath, type SessionId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import type { Location } from "@earendil-works/pi-roam/v1/harness";

const LOOKED_AT = /\.(?:png|jpe?g|gif|webp|svg|pdf|html?)$/i;
const IN_BACKTICKS = /`([^`\n\s]+)`/g;

/** The files that `text` names and that are there, each as the tab Roam opens for it. */
export async function lookedAtFiles(
	text: string,
	session: SessionId,
	location: Location | undefined,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<readonly { readonly id: string; readonly name: string; readonly at: number }[]> {
	if (location?.machine === undefined) return [];
	const { machine, folder } = location;
	const paths = new Map<string, number>();
	for (const { 1: written = "", index } of text.matchAll(IN_BACKTICKS)) {
		const path = LOOKED_AT.test(written) ? resolvedPath(folder ?? "", written) : undefined;
		if (path?.startsWith("/") === true && !paths.has(path)) paths.set(path, index);
	}
	if (paths.size === 0) return [];
	const files = await ctx.get(Files, { workspace: session, machine }).catch(() => undefined);
	const there = await Promise.all(
		[...paths].map(async ([path, at]) => {
			const found = await files?.info?.({ path }, ctx).catch(() => undefined);
			return found === undefined ? [] : [{ id: fileTab(machine, path), name: lastName(path), at }];
		}),
	);
	return there.flat();
}

/** The tab of a file in Roam's File view: a part with a tab for each file. */
function fileTab(machine: string, path: string): string {
	return `side:${["pi.files.file", machine, ...path.split("/").filter(Boolean)].map(encodeURIComponent).join("/")}`;
}
