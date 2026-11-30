import { calcBoundingBox } from "@jiscribe/geometry";
import type { Rect } from "@jiscribe/geometry";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import { isGroupState } from "../../states/objects/primitives/group/GroupState";
import {
	calcStateRotatedBounds,
	calcStateRotatedLeafBounds,
} from "../../states/utils/calcStateRotatedBounds";
import type { CanvasControllerState, DragStartSnapshot } from "../CanvasTypes";

/**
 * What a dragged group holds apart from what the drag moves, measured once from the
 * drag's start: the corner the group is held at, and how far right and down the
 * shapes the drag leaves alone reach (null for a group the drag moves the whole of).
 */
export type DraggedGroupStart = {
	/** The ids dragged inside the group, sorted, so a selection changed mid-drag measures afresh. */
	selectionKey: string;
	/** Left edge of the group's box at the drag's start. */
	left: number;
	/** Top edge of the group's box at the drag's start. */
	top: number;
	/** The right and bottom edges of what the drag leaves in place; null when it leaves nothing. */
	unmovedReach: { right: number; bottom: number } | null;
};

/**
 * One entry per drag (its start snapshot) and group, so the shapes a drag does not
 * move are measured once for the whole drag. Keyed on the snapshot's identity, which
 * a drag keeps from its start to its end (CanvasDrag.startSnapshot), so an entry goes
 * with the drag it belongs to.
 */
const draggedGroupStartCache = new WeakMap<
	DragStartSnapshot,
	Map<string, DraggedGroupStart>
>();

/** How far right and down the shapes under `id` reach, leaving out the subtrees the drag moves. */
const measureUnmovedReach = (
	id: string,
	objects: Readonly<Record<string, ObjectState>>,
	draggedIds: ReadonlySet<string>,
): { right: number; bottom: number } | null => {
	let reach: { right: number; bottom: number } | null = null;
	const visit = (objectId: string): void => {
		const object = objects[objectId];
		if (object === undefined || draggedIds.has(objectId)) {
			return;
		}
		if (isGroupState(object)) {
			object.childIds.forEach(visit);
			return;
		}
		const box = calcStateRotatedBounds(object, objects);
		if (box === null) {
			return;
		}
		reach = {
			right: Math.max(reach?.right ?? -Infinity, box.x + box.width),
			bottom: Math.max(reach?.bottom ?? -Infinity, box.y + box.height),
		};
	};
	const group = objects[id];
	if (isGroupState(group)) {
		group.childIds.forEach(visit);
	}
	return reach;
};

/**
 * The start-of-drag measure of one dragged group (see {@link DraggedGroupStart}),
 * taken from the snapshot the first time a drag asks for it and handed back as the
 * very same object for the rest of that drag.
 *
 * @param snapshot - The drag's start snapshot; its objects are what is measured, and its identity what the measure is kept under
 * @param groupId - The group the flow stacks that the drag works inside
 * @param draggedIds - The ids the drag moves inside that group, the shapes their subtrees hold left out of the measure
 */
export const readDraggedGroupStart = (
	snapshot: DragStartSnapshot,
	groupId: string,
	draggedIds: readonly string[],
): DraggedGroupStart | null => {
	const startGroup = snapshot.objects[groupId];
	if (!isGroupState(startGroup)) {
		return null;
	}
	const selectionKey = [...draggedIds].sort().join("\n");
	let starts = draggedGroupStartCache.get(snapshot);
	const cached = starts?.get(groupId);
	if (cached !== undefined && cached.selectionKey === selectionKey) {
		return cached;
	}
	const startBox = calcBoundingBox(startGroup);
	const start: DraggedGroupStart = {
		selectionKey,
		left: startBox.left,
		top: startBox.top,
		unmovedReach: measureUnmovedReach(
			groupId,
			snapshot.objects,
			new Set(draggedIds),
		),
	};
	if (starts === undefined) {
		starts = new Map();
		draggedGroupStartCache.set(snapshot, starts);
	}
	starts.set(groupId, start);
	return start;
};

/**
 * The groups a flow stacks that a move or transform drag under way is working
 * inside — the group directly in the flow above each dragged object, not one that is
 * dragged itself — each with the box to stack it by this frame: from the top-left the
 * group's box had when the drag started, which is where it is held, to the right and
 * bottom edges of what it holds now. What the drag leaves in place is measured once
 * per drag (readDraggedGroupStart); only the dragged shapes are measured each frame.
 * A shape dragged above or left of the corner adds nothing to the box.
 *
 * @param state - The drag frame's state; its `drag` and `selection` say what is dragged
 * @returns Undefined when no such drag is under way, the dragEnd included: by then the handler has settled the group's frame and the flow places the group by it
 */
export const readDraggedGroupBoxes = (
	state: CanvasControllerState,
): ReadonlyMap<string, Rect> | undefined => {
	const { drag } = state;
	if (drag === null || (drag.kind !== "move" && drag.kind !== "transform")) {
		return undefined;
	}
	const draggedIdsByGroup = new Map<string, string[]>();
	for (const selectedId of state.selection.objectIds) {
		let childId = selectedId;
		let parent = state.objects[state.objects[childId]?.parentId ?? ""];
		// Bounded by the depth of the tree, which the parser keeps acyclic.
		while (parent !== undefined && !isFlowState(parent)) {
			childId = parent.id;
			parent = state.objects[parent.parentId ?? ""];
		}
		if (parent === undefined || childId === selectedId) {
			continue;
		}
		const draggedIds = draggedIdsByGroup.get(childId) ?? [];
		draggedIds.push(selectedId);
		draggedIdsByGroup.set(childId, draggedIds);
	}
	let boxes: Map<string, Rect> | undefined;
	for (const [groupId, draggedIds] of draggedIdsByGroup) {
		const start = readDraggedGroupStart(
			drag.startSnapshot,
			groupId,
			draggedIds,
		);
		if (start === null) {
			continue;
		}
		let right = start.unmovedReach?.right ?? -Infinity;
		let bottom = start.unmovedReach?.bottom ?? -Infinity;
		for (const draggedId of draggedIds) {
			const dragged = state.objects[draggedId];
			const box =
				dragged === undefined
					? null
					: calcStateRotatedLeafBounds(dragged, state.objects);
			if (box !== null) {
				right = Math.max(right, box.x + box.width);
				bottom = Math.max(bottom, box.y + box.height);
			}
		}
		if (right === -Infinity || bottom === -Infinity) {
			continue;
		}
		boxes ??= new Map();
		boxes.set(groupId, {
			x: start.left,
			y: start.top,
			width: Math.max(right - start.left, 0),
			height: Math.max(bottom - start.top, 0),
		});
	}
	return boxes;
};
