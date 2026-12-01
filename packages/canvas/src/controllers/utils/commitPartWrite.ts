import { remapConnectorEnds } from "./remapConnectorEnds";
import { updateGroupBoundsFromRoot } from "./updateGroupBoundsFromRoot";
import type { ObjectPartKindDefinition } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ObjectPartSelection } from "../selection/CanvasSelection";

/**
 * What a part kind wrote into its object, in the shape its accepted `delete`
 * answers (ObjectPartKindDefinition.delete): the object, and the connect points
 * the write moved. A paste, which moves none, gives the object alone.
 */
export type PartWrite = NonNullable<
	ReturnType<NonNullable<ObjectPartKindDefinition["delete"]>>
>;

/**
 * Commits what a part kind wrote into one object as one command edit (plain
 * spread of the objects map, no copy-on-write view): the object, and the
 * connector ends its `connectPointRemap` moves. Shared by the part deletion
 * (commitPartDeletion), Cut over a picked part and a paste into one, so they
 * leave the same state. The content resizer, the connector re-route and the
 * history are the caller's settling.
 *
 * @param state - The state the write was worked out against
 * @param write - The kind's answer
 * @param part - The part pick to leave: the selected object stays selected either way, and null drops the pick
 * @returns The state with the object written, `lastDuplicate` cleared, `commitVersion` advanced by one and the owner's ancestor groups re-bounded; `mode` is left as it stands
 */
export const commitPartWrite = (
	state: CanvasControllerState,
	write: PartWrite,
	part: ObjectPartSelection | null,
): CanvasControllerState => {
	const { object: writtenObject, connectPointRemap } = write;
	const objects = {
		...state.objects,
		[writtenObject.id]: writtenObject,
	};
	const nextState: CanvasControllerState = {
		...state,
		objects:
			connectPointRemap === undefined
				? objects
				: remapConnectorEnds(objects, writtenObject.id, connectPointRemap),
		selection:
			part === state.selection.part
				? state.selection
				: { ...state.selection, part },
		// A part write is not something a duplicate can be offset from any more.
		lastDuplicate: null,
		commitVersion: state.commitVersion + 1,
	};

	return writtenObject.parentId
		? updateGroupBoundsFromRoot(nextState, writtenObject.parentId)
		: nextState;
};
