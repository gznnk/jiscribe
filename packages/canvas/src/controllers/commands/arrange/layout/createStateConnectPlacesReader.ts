import {
	type LayoutConnectPlacesReader,
	createLayoutConnectPlacesReader,
} from "@jiscribe/doc";

import { isObjectTransformed } from "./isObjectTransformed";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";

/**
 * The places the canvas's objects answer (`ObjectDocDefinition.layoutConnectPlaces`), by
 * id, each read from the object's doc as the doc layer's layout reads it. None for a
 * rotated or flipped object: it is laid out by its untransformed box, which is not where
 * its connect points stand, so the ends on them stay.
 *
 * @param objects - The objects as they are before the layout; an id not among them has no place
 */
export const createStateConnectPlacesReader = (
	objects: Readonly<Record<string, ObjectState>>,
	registries: Pick<
		ICanvasRegistries,
		"objectLayoutConnectPlaces" | "objectMapper"
	>,
): LayoutConnectPlacesReader =>
	createLayoutConnectPlacesReader((ownerId) => {
		const owner = objects[ownerId];
		return owner === undefined || isObjectTransformed(owner)
			? undefined
			: registries.objectLayoutConnectPlaces.get(owner.type)?.(
					registries.objectMapper.toDoc(owner),
				);
	});
