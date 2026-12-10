import { bench, describe } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createCowObjects } from "../../../utils/cowObjects";
import { fitGroupFrames } from "../fitGroupFrames";

const GROUP_COUNT = 100;
const SHAPES_PER_GROUP = 20;
const MOVED_ID = "s-0-0";

const frame = (
	id: string,
	type: string,
	cx: number,
	cy: number,
	parentId?: string,
) =>
	({
		id,
		type,
		cx,
		cy,
		width: 40,
		height: 40,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		parentId,
	}) as unknown as ObjectState;

/** 2000 shapes in 100 groups of 20, every group frame already fitted. */
const buildObjects = (): Record<string, ObjectState> => {
	const objects: Record<string, ObjectState> = {};
	for (let groupIndex = 0; groupIndex < GROUP_COUNT; groupIndex++) {
		const groupId = `g-${groupIndex}`;
		const childIds: string[] = [];
		for (let shapeIndex = 0; shapeIndex < SHAPES_PER_GROUP; shapeIndex++) {
			const id = `s-${groupIndex}-${shapeIndex}`;
			childIds.push(id);
			objects[id] = frame(
				id,
				"rect",
				groupIndex * 400 + shapeIndex * 15 + 20,
				shapeIndex * 15 + 20,
				groupId,
			);
		}
		objects[groupId] = {
			...frame(groupId, "group", groupIndex * 400 + 162.5, 162.5),
			width: 325,
			height: 325,
			childIds,
		} as ObjectState;
	}
	return objects;
};

const stateOf = (objects: Record<string, ObjectState>): CanvasControllerState =>
	({ objects }) as unknown as CanvasControllerState;

const baseObjects = buildObjects();
const movedObject = { ...baseObjects[MOVED_ID], cx: -100 } as ObjectState;

// What a command hands the step: a plain record, one grouped shape rewritten.
const commandState = stateOf({ ...baseObjects, [MOVED_ID]: movedObject });

// A drag frame: the same write through a copy-on-write view.
const dragView = createCowObjects(baseObjects);
dragView[MOVED_ID] = movedObject;
const dragState = stateOf(dragView);

describe("fitGroupFrames: one grouped shape moved, 2000 shapes in 100 groups", () => {
	bench("plain records (a command)", () => {
		fitGroupFrames(commandState, baseObjects);
	});

	bench("a copy-on-write view (a drag frame)", () => {
		fitGroupFrames(dragState, baseObjects);
	});
});
