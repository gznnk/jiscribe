import type { Poly } from "@jiscribe/doc";
import { isPoly } from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";
import {
	calcVectorAngleRad,
	convertPointsToTransformedFrame,
	isTransformedFrame,
	normalizeAngleDeg,
	radiansToDegrees,
	roundToDecimal,
} from "@jiscribe/geometry";

import { updateSingleGroupBounds } from "./updateSingleGroupBounds";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../../../states/objects/primitives/group/GroupState";
import { readPolyBoundsPoints } from "../../../../../../states/utils/readPolyBoundsPoints";
import { rotateChildren } from "../../../../../behaviors/base/GroupChildrenTransform";
import { rotatePolyAboutCenter } from "../../../../../behaviors/base/PolyTransform";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../../registries/ICanvasRegistries";
import { createCowObjects } from "../../../../../utils/cowObjects";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";

/** Angle step the rotation snaps to while Shift is held, in degrees */
const ROTATION_SNAP_STEP_DEG = 15;

/**
 * Rounds an angle to the nearest multiple of the snap step.
 * The result is not normalized, so 352.5 or above gives 360.
 */
const snapAngleToStepDeg = (degrees: number): number =>
	Math.round(degrees / ROTATION_SNAP_STEP_DEG) * ROTATION_SNAP_STEP_DEG;

/**
 * Handles dragging on the rotation anchor (rotation handle).
 *
 * A single polygon or polyline stores no angle: its vertices and their handles
 * turn about the center of its outline's start bounding box (curves included,
 * readPolyBoundsPoints), and the turned frame goes to
 * `drag.pointsFrame` for the knob to be drawn on.
 */
export function handleRotationDrag(
	state: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): CanvasControllerState {
	const dragStartSnapshot = state.drag?.startSnapshot;
	if (!dragStartSnapshot) {
		return state;
	}

	// Determine the target frame (multiSelectGroup for multi-selection, the selected object for single selection)
	let startFrame: TransformedFrame | null = null;
	let selectedId: string | null = null;
	let startPoly: (ObjectState & Poly) | null = null;
	const isMultiSelect = state.selection.objectIds.length > 1;

	if (isMultiSelect) {
		// For multi-selection, use multiSelectGroup
		const multiSelectGroup = dragStartSnapshot.multiSelectGroup;
		if (multiSelectGroup && isTransformedFrame(multiSelectGroup)) {
			startFrame = multiSelectGroup;
		}
	} else if (state.selection.objectIds.length === 1) {
		// For single selection
		selectedId = state.selection.objectIds[0];
		const startObject = dragStartSnapshot.objects[selectedId];
		if (startObject && isTransformedFrame(startObject)) {
			startFrame = startObject;
		} else if (
			startObject &&
			isPoly(startObject) &&
			startObject.type !== "connector"
		) {
			startFrame = convertPointsToTransformedFrame([
				...readPolyBoundsPoints(startObject),
			]);
			startPoly = startObject;
		}
	}

	if (!startFrame) {
		return state;
	}

	// Cursor position in world space
	const cursorX = event.last.x;
	const cursorY = event.last.y;

	// Compute the angle of the vector from the center point to the cursor
	const radian = calcVectorAngleRad(
		cursorX,
		cursorY,
		startFrame.cx,
		startFrame.cy,
	);

	// Compute the reference angle of the rotation point (toward the top-right)
	const rotatePointRadian = calcVectorAngleRad(
		startFrame.cx + startFrame.width,
		startFrame.cy - startFrame.height,
		startFrame.cx,
		startFrame.cy,
	);

	// Compute the new rotation angle (0-360 degrees, rounded to an integer;
	// snapped to ROTATION_SNAP_STEP_DEG steps while Shift is held)
	const rawRotationDeg = radiansToDegrees(radian - rotatePointRadian);
	const newRotation = normalizeAngleDeg(
		event.mods.shift
			? snapAngleToStepDeg(rawRotationDeg)
			: roundToDecimal(rawRotationDeg, 0),
	);

	// Build the updated object map from dragStartSnapshot (COW view, #213)
	const updatedObjects = createCowObjects(dragStartSnapshot.objects);

	let nextState: CanvasControllerState;

	if (isMultiSelect) {
		// Multi-selection: rotate each selected object relative to multiSelectGroup
		const startGroup = startFrame as GroupState;
		const updatedGroup: GroupState = {
			...startGroup,
			rotation: newRotation,
		};

		const rotatedChildren = rotateChildren(
			startGroup,
			newRotation,
			updatedGroup,
			updatedObjects,
			registries.objectBehavior,
		);
		Object.assign(updatedObjects, rotatedChildren);

		// Update multiSelectGroup as well
		nextState = {
			...state,
			objects: updatedObjects,
			multiSelectGroup: updatedGroup,
		};

		// Group frames are settled on release, not mid-drag (groupFrameSettleStep).
	} else {
		// Single selection: rotate the selected object itself
		if (!selectedId) {
			return state;
		}

		if (startPoly) {
			// The start frame is axis-aligned, so the angle is the turn itself.
			updatedObjects[selectedId] = rotatePolyAboutCenter(
				startPoly,
				{ x: startFrame.cx, y: startFrame.cy },
				newRotation,
			);
			const drag = state.drag;
			return {
				...state,
				objects: updatedObjects,
				drag:
					drag?.kind === "transform"
						? { ...drag, pointsFrame: { ...startFrame, rotation: newRotation } }
						: drag,
			};
		}

		const startObject = dragStartSnapshot.objects[selectedId];
		if (!startObject) {
			return state;
		}

		const updatedObject = {
			...startObject,
			rotation: newRotation,
		};
		updatedObjects[selectedId] = updatedObject;

		// If it is a group, also rotate the child objects
		if (updatedObject.type === "group") {
			const rotatedChildren = rotateChildren(
				startObject as GroupState,
				newRotation,
				updatedObject as GroupState,
				dragStartSnapshot.objects,
				registries.objectBehavior,
			);
			Object.assign(updatedObjects, rotatedChildren);
		}

		nextState = {
			...state,
			objects: updatedObjects,
		};

		// Only for a single group selection, update that group's own bounds (during drag).
		// Its ancestors are settled on release (groupFrameSettleStep).
		if (updatedObject.type === "group") {
			return updateSingleGroupBounds(nextState, selectedId);
		}
	}

	return nextState;
}
