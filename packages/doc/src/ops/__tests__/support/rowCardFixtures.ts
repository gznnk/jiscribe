import { regionDefinition, rowCardDefinition } from "./pluginFixtures";
import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { OwnedEndpointRef } from "../../../model/objects/types/EndpointRef";
import { createDocOps } from "../../createDocOps";

/** Doc-ops over the built-in types, `row-card` and `region` (see pluginFixtures). */
export const rowCardDocOps = createDocOps({
	plugins: [
		{
			id: "row-card-plugin",
			objects: { "row-card": rowCardDefinition, region: regionDefinition },
		},
	],
});

/**
 * Add a row card and answer its id, `row-card-1` for the first.
 *
 * @param x - Left edge; the card is 100 by 100, its rows 20, 40, 60 and 80 below `y`
 */
export const addRowCard = (doc: CanvasDoc, x: number, y: number): string =>
	rowCardDocOps.addObject(doc, "row-card", { x, y });

/** The stored end on a declared connect point of an object. */
export const onPoint = (ownerId: string, id: string): OwnedEndpointRef => ({
	owner: { id: ownerId },
	anchor: { kind: "connectPoint", id },
});
