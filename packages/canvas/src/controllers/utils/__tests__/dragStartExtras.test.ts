import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { DragStartSnapshot } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { createInertDrag } from "../createInertDrag";
import {
	createDragStartExtraKey,
	readDragStartExtra,
	withDragStartExtra,
} from "../dragStartExtras";

const COUNT_KEY = createDragStartExtraKey<number>("test.count");
const LABEL_KEY = createDragStartExtraKey<string>("test.label");

const emptyDoc = { version: 1, root: [] } as unknown as CanvasDoc;

const withOpenDrag = () => {
	const state = createTestState(emptyDoc);
	return {
		...state,
		drag: createInertDrag({
			objects: state.objects,
		} as unknown as DragStartSnapshot),
	};
};

describe("the values a drag's start snapshot holds under a key", () => {
	it("reads a value back under the key it went in with", () => {
		const state = withDragStartExtra(withOpenDrag(), COUNT_KEY, 3);

		expect(readDragStartExtra(state.drag?.startSnapshot, COUNT_KEY)).toBe(3);
	});

	it("keeps the value under another key", () => {
		const state = withDragStartExtra(
			withDragStartExtra(withOpenDrag(), COUNT_KEY, 3),
			LABEL_KEY,
			"three",
		);

		expect(readDragStartExtra(state.drag?.startSnapshot, COUNT_KEY)).toBe(3);
		expect(readDragStartExtra(state.drag?.startSnapshot, LABEL_KEY)).toBe(
			"three",
		);
	});

	it("is undefined with no snapshot, no extras, or nothing under the key", () => {
		const opened = withOpenDrag();

		expect(readDragStartExtra(undefined, COUNT_KEY)).toBeUndefined();
		expect(
			readDragStartExtra(opened.drag.startSnapshot, COUNT_KEY),
		).toBeUndefined();
		expect(
			readDragStartExtra(
				withDragStartExtra(opened, LABEL_KEY, "x").drag?.startSnapshot,
				COUNT_KEY,
			),
		).toBeUndefined();
	});

	it("leaves a state with no drag open as it is", () => {
		const state = createTestState(emptyDoc);

		expect(withDragStartExtra(state, COUNT_KEY, 3)).toBe(state);
	});

	it("copies the snapshot rather than writing into it", () => {
		const opened = withOpenDrag();

		const state = withDragStartExtra(opened, COUNT_KEY, 3);

		expect(state.drag?.startSnapshot).not.toBe(opened.drag.startSnapshot);
		expect(opened.drag.startSnapshot.extras).toBeUndefined();
	});
});
