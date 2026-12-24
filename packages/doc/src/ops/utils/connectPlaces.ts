import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import {
	type LayoutConnectPlacesReader,
	createLayoutConnectPlacesReader,
	listLayoutConnectPlaces,
} from "../../rules/connector/layoutConnectPlaces";

/**
 * The places of the objects given (see listLayoutConnectPlaces), by id; an id not among
 * them has none, and nor has an object of a type `definitions` does not know.
 */
export const createConnectPlacesReader = (
	objects: readonly ObjectRecord[],
	definitions: DocDefinitions,
): LayoutConnectPlacesReader => {
	const objectById = new Map(objects.map((object) => [object.id, object]));
	return createLayoutConnectPlacesReader((ownerId) => {
		const owner = objectById.get(ownerId);
		const definition =
			owner === undefined ? undefined : definitions.get(owner.type);
		return owner === undefined || definition === undefined
			? undefined
			: listLayoutConnectPlaces(owner, definition);
	});
};
