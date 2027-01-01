// Draws one of Roam's own components inside one of ours, for a part of the page that has no slot to add to.

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import type { ComponentToken } from "@earendil-works/pi-roam/v1/web/kit";
import type { ComponentType } from "react";

/** Puts what `over` makes of Roam's own component in its place. Without one to draw, all stays as it is. */
export function wrapComponent<P>(
	host: FacetHost<PiRoamPrincipal>,
	id: Parameters<typeof contribute>[1],
	token: ComponentToken<P>,
	over: (roamsOwn: ComponentType<P>) => ComponentType<P>,
): void {
	contribute(host, id, (self) => {
		// Cast: the registry keeps a component under its token's name, with the token's props. After an update of this
		// plugin it still has the one before, which knows what it draws.
		const found = self.registry(Components).value.get(token.name)?.value.component as Wrapped<P> | undefined;
		if (found === undefined) return;
		const roamsOwn = found.drawsWith ?? found;
		const ours = Object.assign(over(roamsOwn), { drawsWith: roamsOwn });
		self.contribute(Components, [componentOf(token, ours, { replaces: true })]);
	});
}

type Wrapped<P> = ComponentType<P> & { readonly drawsWith?: ComponentType<P> };
