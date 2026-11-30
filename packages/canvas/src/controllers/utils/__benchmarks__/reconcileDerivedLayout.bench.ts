import { bench, describe } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { createObjectContentResizerRegistry } from "../../../states/registry/ObjectContentResizerRegistry";
import type { CanvasControllerState } from "../../CanvasTypes";
import { reconcileDerivedLayout } from "../reconcileDerivedLayout";

const OBJECT_COUNT = 2000;

const buildObjects = (): Record<string, ObjectState> => {
	const objects: Record<string, ObjectState> = {};
	for (let index = 0; index < OBJECT_COUNT; index++) {
		const id = `obj-${index}`;
		objects[id] = {
			id,
			type: "rect",
			cx: index,
			cy: index,
			width: 100,
			height: 60,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
		} as unknown as ObjectState;
	}
	return objects;
};

const baseObjects = buildObjects();
const rootIds = Object.keys(baseObjects);
const contentResizer = createObjectContentResizerRegistry();

const stateOf = (objects: Record<string, ObjectState>): CanvasControllerState =>
	({ objects, rootIds }) as unknown as CanvasControllerState;

const previousState = stateOf(baseObjects);

// One edit outside a drag: a plain record sharing every entry but the one
// written, so neither pass can narrow its scan through a copy-on-write view.
const plainState = stateOf({
	...baseObjects,
	"obj-0": { ...baseObjects["obj-0"], cx: 999 } as ObjectState,
});

describe("reconcileDerivedLayout: one edit in a document holding no flow", () => {
	bench(`${OBJECT_COUNT} objects, plain record`, () => {
		reconcileDerivedLayout(plainState, previousState, contentResizer);
	});
});
