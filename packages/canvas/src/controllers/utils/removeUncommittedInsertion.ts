import { NORMAL_MODE } from "./normalMode";
import {
	isParentState,
	type ParentState,
} from "../../states/objects/base/ParentState";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Takes out the object an edit session was opened on together with its insertion
 * (`TextEditDraft.uncommittedInsertion`: a flow's paragraph from its "+"), closes the
 * session and selects the parent it was put into, so that parent's "+" shows again;
 * a press ending the session writes its own selection over this one afterwards. The
 * parent's settle step closes the stack up.
 *
 * The insertion normally never reached the history, so neither does taking it out.
 * Where another commit recorded it meanwhile (`history.present` holds it), taking it
 * out is a commit of its own.
 *
 * @param state - The state the session is open on
 * @param objectId - The inserted object, a direct child of a parent
 * @returns The state without the object and with the session closed
 */
export const removeUncommittedInsertion = (
	state: CanvasControllerState,
	objectId: string,
): CanvasControllerState => {
	const parentId = state.objects[objectId]?.parentId;
	const parent = parentId === undefined ? undefined : state.objects[parentId];
	const objects = { ...state.objects };
	delete objects[objectId];
	if (isParentState(parent)) {
		const closedParent: ParentState = {
			...parent,
			childIds: parent.childIds.filter((childId) => childId !== objectId),
		};
		objects[parent.id] = closedParent;
	}
	const isRecorded =
		state.history.present.source.objects[objectId] !== undefined;
	return {
		...state,
		objects,
		selection: {
			objectIds: parent === undefined ? [] : [parent.id],
			part: null,
		},
		mode: NORMAL_MODE,
		commitVersion: isRecorded ? state.commitVersion + 1 : state.commitVersion,
	};
};
