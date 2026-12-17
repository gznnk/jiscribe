import {
	convertBoundingBoxToRect,
	unionBoundingBoxes,
} from "@jiscribe/geometry";
import type { BoundingBox, Point, Rect } from "@jiscribe/geometry";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { isConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { isGroupState } from "../../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../../selection/readers/createMultiSelectGroup";
import { getSelectedConnectorId } from "../../../selection/readers/getSelectedConnectorId";
import {
	collectCowChangedKeys,
	createCowObjects,
} from "../../../utils/cowObjects";
import { calcObjectBoundingBox } from "../../../utils/extent/calcObjectBoundingBox";
import { moveObjectTree } from "../../../utils/move/moveObjectTree";
import { getTopLevelSelectedIds } from "../../../utils/tree/getTopLevelSelectedIds";

/**
 * A delta component smaller than this (canvas px) counts as 0: a rotated shape's
 * box comes from cos / sin, so aligning it again measures a residue of ~1e-14.
 */
const ALIGN_DELTA_TOLERANCE = 1e-6;

/** One block the align and distribute commands measure and move as a whole. */
export type AlignUnit = {
	id: string;
	/** Axis-aligned box it occupies (calcUnitBox), in canvas coordinates. */
	box: Rect;
};

/**
 * Whether the align / distribute commands are offered: at least `minUnitCount`
 * objects selected, outside text editing. Counts ids without measuring, since the
 * sidebar asks on every render; a selection that turns out to hold fewer units
 * leaves `execute` returning the state unchanged.
 */
export const canAlignSelection = (
	state: CanvasControllerState,
	minUnitCount: number,
): boolean =>
	state.selection.objectIds.length >= minUnitCount &&
	state.mode.kind !== "textEdit" &&
	getSelectedConnectorId(state) === null;

/**
 * The box a unit is aligned by: what the object occupies as drawn, a group's being
 * the one around the shapes in it. A connector in a group adds nothing, since it
 * follows the shapes it joins; that is where this differs from calcObjectBoundingBox.
 */
const calcUnitBox = (
	object: ObjectState,
	objects: Record<string, ObjectState>,
): BoundingBox | null => {
	if (!isGroupState(object)) {
		return calcObjectBoundingBox(object, objects);
	}
	return unionBoundingBoxes(
		object.childIds.map((childId) => {
			const child = objects[childId];
			return child === undefined || isConnectorState(child)
				? null
				: calcUnitBox(child, objects);
		}),
	);
};

/**
 * The selected objects that move as one block each, in selection order. An object
 * whose ancestor is also selected moves with that ancestor only; a connector
 * follows its endpoints and an object with no extent has no box (a group holding
 * no shape included), so neither is one.
 */
export const collectAlignUnits = (state: CanvasControllerState): AlignUnit[] =>
	getTopLevelSelectedIds(state.selection.objectIds, state.objects).flatMap(
		(id) => {
			const object = state.objects[id];
			if (!object || isConnectorState(object)) {
				return [];
			}
			const box = calcUnitBox(object, state.objects);
			return box === null ? [] : [{ id, box: convertBoundingBoxToRect(box) }];
		},
	);

const snapToZero = (value: number): number =>
	Math.abs(value) < ALIGN_DELTA_TOLERANCE ? 0 : value;

/**
 * Moves each unit by its own delta, a group with its descendants and a container
 * shape without what lies inside it (moveObjectTree), in one commit. Returns
 * `state` itself when nothing was written, so a second run leaves no empty
 * history entry. Parent group frames are fitted by the settling after the command.
 *
 * @param deltas - One per unit, in the order of `units`
 */
export const moveAlignUnits = (
	state: CanvasControllerState,
	registries: ICanvasRegistries,
	units: readonly AlignUnit[],
	deltas: readonly Point[],
): CanvasControllerState => {
	const objects = createCowObjects(state.objects);
	units.forEach((unit, index) => {
		const delta = {
			x: snapToZero(deltas[index].x),
			y: snapToZero(deltas[index].y),
		};
		if (delta.x === 0 && delta.y === 0) {
			return;
		}
		moveObjectTree(
			unit.id,
			state.objects,
			objects,
			delta,
			registries.objectBehavior,
		);
	});

	// A type with no moveByDelta is skipped by moveObjectTree, so what moved is
	// read off what was written rather than off the deltas.
	const hasWritten = [
		...(collectCowChangedKeys(objects, state.objects) ?? []),
	].some((id) => objects[id] !== state.objects[id]);
	if (!hasWritten) {
		return state;
	}
	// Left a COW view, as the nudge leaves its result (see MoveCommands).
	return {
		...state,
		objects,
		multiSelectGroup:
			state.multiSelectGroup === null
				? null
				: createMultiSelectGroup(
						state.selection.objectIds,
						objects,
						registries,
						state.multiSelectGroup,
					),
		commitVersion: state.commitVersion + 1,
	};
};
