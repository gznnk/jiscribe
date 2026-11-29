import { remapConnectorEnds } from "./remapConnectorEnds";
import { updateGroupBoundsFromRoot } from "./updateGroupBoundsFromRoot";
import type { ObjectPartKindDefinition } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import type { CanvasControllerState } from "../CanvasTypes";

/** What a part kind's `delete` gives back when it accepts the deletion. */
type PartDeletion = NonNullable<
	ReturnType<NonNullable<ObjectPartKindDefinition["delete"]>>
>;

/**
 * Commits what a part kind's `delete` gave back as one command edit (plain
 * spread of the objects map, no copy-on-write view): the object, and the
 * connector ends its `connectPointRemap` moves. Shared by Delete over a picked
 * part and by a text edit committing its slot away (commitTextEditIfNeeded), so
 * the two leave the same state.
 *
 * @param state - The state the deletion was worked out against
 * @param deletion - The kind's accepted answer; its object replaces the one under the same id
 * @returns The state with the object written, the part pick dropped, `lastDuplicate` cleared, `commitVersion` advanced by one and the owner's ancestor groups re-bounded; `mode` is left as it stands
 */
export const commitPartDeletion = (
	state: CanvasControllerState,
	deletion: PartDeletion,
): CanvasControllerState => {
	const { object: deletedObject, connectPointRemap } = deletion;
	const objects = {
		...state.objects,
		[deletedObject.id]: deletedObject,
	};
	const nextState: CanvasControllerState = {
		...state,
		objects:
			connectPointRemap === undefined
				? objects
				: remapConnectorEnds(objects, deletedObject.id, connectPointRemap),
		// Removing a part renumbers the ids of a positional kind (the vertices), so
		// the pick is dropped rather than left addressing whoever took the number
		// over (see ObjectPartSelection).
		selection: { ...state.selection, part: null },
		// A deletion is not something a duplicate can be offset from any more.
		lastDuplicate: null,
		commitVersion: state.commitVersion + 1,
	};

	return deletedObject.parentId
		? updateGroupBoundsFromRoot(nextState, deletedObject.parentId)
		: nextState;
};
