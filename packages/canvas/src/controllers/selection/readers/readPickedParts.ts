import { collectObjectPartIds } from "./collectObjectPartIds";
import type { ObjectPartPick } from "../../../rendering/objects/registry/ObjectPartClipboardTypes";
import type { ObjectPartKindDefinition } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";

/** The parts picked inside the one selected object, with what its type declares for their kind. */
export type PickedParts = {
	/** The object the parts belong to, the sole selected one. */
	object: ObjectState;
	/** The definition registered for `(object.type, selection.part.kind)`. */
	partKind: ObjectPartKindDefinition;
	/** The pick as a part kind's clipboard hooks are handed it. */
	pick: ObjectPartPick;
};

/**
 * The parts picked one level below the selected object, read for a part kind's
 * clipboard hooks (`copy` / `paste`).
 *
 * @param state - The state whose selection is read
 * @param registries - The bundle holding `objectPartKind`
 * @returns Null while nothing is picked below the object, when the owner's type declares no such kind, and when a covered id no longer passes `has`
 */
export const readPickedParts = (
	state: CanvasControllerState,
	registries: Pick<ICanvasRegistries, "objectPartKind">,
): PickedParts | null => {
	const { objectIds, part } = state.selection;
	if (part === null) {
		return null;
	}
	const object = state.objects[objectIds[0]];
	if (object === undefined) {
		return null;
	}
	const partKind = registries.objectPartKind.get(object.type, part.kind);
	if (partKind === undefined) {
		return null;
	}
	const partIds = collectObjectPartIds(part, partKind, object);
	if (!partIds.every((partId) => partKind.has(object, partId))) {
		return null;
	}
	return { object, partKind, pick: { ranges: part.ranges, partIds } };
};
