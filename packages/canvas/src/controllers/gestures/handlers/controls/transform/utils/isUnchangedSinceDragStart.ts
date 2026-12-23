import {
	normalizeDocRotation,
	roundDocCoordinate,
	roundDocSize,
} from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";

import { isPolyGeometryState } from "../../../../../../states/objects/utils/isPolyGeometryState";
import { readTransformedFrame } from "../../../../../../states/objects/utils/readTransformedFrame";
import type {
	CanvasControllerState,
	DragStartSnapshot,
} from "../../../../../CanvasTypes";
import type { TransformAnchorType } from "../TransformAnchorType";

/** Whether two angles in degrees are the same angle as the document stores it */
const isSameStoredRotation = (
	rotation: number,
	startRotation: number,
): boolean =>
	normalizeDocRotation(rotation) === normalizeDocRotation(startRotation);

/** Whether two frames are the same as the document stores them */
const isSameStoredFrame = (
	frame: TransformedFrame,
	startFrame: TransformedFrame,
): boolean =>
	roundDocCoordinate(frame.cx) === roundDocCoordinate(startFrame.cx) &&
	roundDocCoordinate(frame.cy) === roundDocCoordinate(startFrame.cy) &&
	roundDocSize(frame.width) === roundDocSize(startFrame.width) &&
	roundDocSize(frame.height) === roundDocSize(startFrame.height) &&
	isSameStoredRotation(frame.rotation, startFrame.rotation) &&
	frame.scaleX === startFrame.scaleX &&
	frame.scaleY === startFrame.scaleY;

/**
 * The angle the rotation knob left the drag's target at, beside the one it
 * started from: the multi-select group's, the selected frame's, or, for a lone
 * polygon or polyline, which stores no angle, its frame's angle in
 * `selectionPolyRotation` against the one kept in the snapshot (0 where either
 * holds none for it). null when the target has no angle to read.
 */
const readRotationTurn = (
	draggedState: CanvasControllerState,
	startSnapshot: DragStartSnapshot,
): { rotation: number; startRotation: number } | null => {
	const selectedIds = draggedState.selection.objectIds;
	if (selectedIds.length > 1) {
		const group = draggedState.multiSelectGroup;
		const startGroup = startSnapshot.multiSelectGroup;
		return group && startGroup
			? { rotation: group.rotation, startRotation: startGroup.rotation }
			: null;
	}
	const object = draggedState.objects[selectedIds[0]];
	const startObject = startSnapshot.objects[selectedIds[0]];
	const frame = object ? readTransformedFrame(object) : null;
	const startFrame = startObject ? readTransformedFrame(startObject) : null;
	if (frame && startFrame) {
		return { rotation: frame.rotation, startRotation: startFrame.rotation };
	}
	if (!isPolyGeometryState(object)) {
		return null;
	}
	const readPolyRotation = (
		polyRotation: CanvasControllerState["selectionPolyRotation"] | undefined,
	): number =>
		polyRotation?.objectId === selectedIds[0] ? polyRotation.rotation : 0;
	return {
		rotation: readPolyRotation(draggedState.selectionPolyRotation),
		startRotation: readPolyRotation(startSnapshot.selectionPolyRotation),
	};
};

/**
 * Whether a transform drag's last step left the document where the drag
 * started, at the precision the document stores. The rotation knob is judged
 * by the angle it turned its target to, since a turn moves nothing else; a
 * resize by every selected object's frame, descendants following from those.
 *
 * @param draggedState - What the drag's last step returned
 * @param startSnapshot - The drag's snapshot, holding the objects and multi-select group at dragStart
 * @param anchorType - The handle dragged: `"rotation"` for the knob, a resize anchor otherwise
 * @returns false when there is nothing to compare: a resize whose selection
 *   holds an object without a frame, or a turn whose target has no angle
 */
export const isUnchangedSinceDragStart = (
	draggedState: CanvasControllerState,
	startSnapshot: DragStartSnapshot,
	anchorType: TransformAnchorType,
): boolean => {
	if (anchorType === "rotation") {
		const turn = readRotationTurn(draggedState, startSnapshot);
		return (
			turn !== null && isSameStoredRotation(turn.rotation, turn.startRotation)
		);
	}
	return draggedState.selection.objectIds.every((id) => {
		const object = draggedState.objects[id];
		const startObject = startSnapshot.objects[id];
		const frame = object ? readTransformedFrame(object) : null;
		const startFrame = startObject ? readTransformedFrame(startObject) : null;
		return (
			frame !== null &&
			startFrame !== null &&
			isSameStoredFrame(frame, startFrame)
		);
	});
};
