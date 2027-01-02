import type { KindName } from "@earendil-works/pi-roam/v1";

/** The kinds a person looks at. Others, such as instructions or a set of tools, open as settings nobody asked for. */
export const LOOKED_AT: readonly KindName[] = [
	"pi.html-widgets.widget",
	"pi.markdown-documents.document",
	"pi.canvas.board",
	"j10t.viewer-3d.view",
	// Cast: a kind's name is its plugin's, and none of these has to be installed.
] as readonly string[] as readonly KindName[];
