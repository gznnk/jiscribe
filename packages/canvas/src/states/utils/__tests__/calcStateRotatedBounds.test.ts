import { resolveDocDefinitions } from "@jiscribe/doc/definitions/resolveDocDefinitions";
import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import { calcObjectRotatedBounds } from "@jiscribe/doc/rules/geometry/calcObjectRotatedBounds";
import { describe, expect, it } from "vitest";

import { createTestRegistries } from "../../../controllers/registries/createCanvasRegistries";
import { canvasToState } from "../../canvas/CanvasMapper";
import type { ObjectState } from "../../objects/base/ObjectState";
import type { GroupState } from "../../objects/primitives/group/GroupState";
import { calcStateRotatedBounds } from "../calcStateRotatedBounds";

const registries = createTestRegistries();
const docDefinitions = resolveDocDefinitions(undefined);

/** The box both sides give the root object `id` of `root`, the doc side first. */
const measureBothSides = (root: ObjectDoc[], id: string) => {
	const doc = { version: 1, root } as unknown as CanvasDoc;
	const state = canvasToState(
		doc,
		registries.objectMapper,
		registries.objectContentResizer,
	);
	const objectDoc = root.find((object) => object.id === id) as ObjectDoc;
	return {
		docBounds: calcObjectRotatedBounds(objectDoc, docDefinitions),
		stateBounds: calcStateRotatedBounds(state.objects[id], state.objects),
		state,
	};
};

const expectSameBox = (
	docBounds: ReturnType<typeof calcObjectRotatedBounds>,
	stateBounds: ReturnType<typeof calcStateRotatedBounds>,
) => {
	expect(docBounds).not.toBeNull();
	expect(stateBounds).not.toBeNull();
	for (const key of ["x", "y", "width", "height"] as const) {
		expect(stateBounds?.[key]).toBeCloseTo(docBounds?.[key] ?? NaN, 9);
	}
};

const turnedRect = {
	id: "rect-1",
	type: "rect",
	x: 100,
	y: 50,
	width: 120,
	height: 40,
	rotation: 30,
} as unknown as ObjectDoc;

describe("calcStateRotatedBounds", () => {
	it("measures a turned shape as the doc layer does", () => {
		const { docBounds, stateBounds } = measureBothSides([turnedRect], "rect-1");

		expectSameBox(docBounds, stateBounds);
		// Wider than the shape itself: the turn is in the box.
		expect(stateBounds?.width).toBeGreaterThan(120);
	});

	it("measures an upright group holding a turned shape and a polyline as the doc layer does", () => {
		const group = {
			id: "group-1",
			type: "group",
			children: [
				turnedRect,
				{
					id: "line-1",
					type: "polyline",
					points: [
						{ x: 300, y: 10 },
						{ x: 360, y: 200 },
					],
				},
			],
		} as unknown as ObjectDoc;

		const { docBounds, stateBounds } = measureBothSides([group], "group-1");

		expectSameBox(docBounds, stateBounds);
	});

	it("measures a turned group by its children, as the doc layer does, not by its own turned frame", () => {
		const group = {
			id: "group-1",
			type: "group",
			rotation: 45,
			children: [
				turnedRect,
				{
					id: "rect-2",
					type: "rect",
					x: 300,
					y: 200,
					width: 50,
					height: 50,
				},
			],
		} as unknown as ObjectDoc;

		const { docBounds, stateBounds } = measureBothSides([group], "group-1");

		expectSameBox(docBounds, stateBounds);
	});

	it("reads an upright group off its frame, so a child moved under a frame not yet settled changes nothing", () => {
		const group = {
			id: "group-1",
			type: "group",
			children: [
				turnedRect,
				{ id: "rect-2", type: "rect", x: 300, y: 200, width: 50, height: 50 },
			],
		} as unknown as ObjectDoc;
		const { state, stateBounds } = measureBothSides([group], "group-1");
		const rect2 = state.objects["rect-2"] as unknown as { cx: number };
		const movedObjects: Record<string, ObjectState> = {
			...state.objects,
			"rect-2": {
				...state.objects["rect-2"],
				cx: rect2.cx + 500,
			} as ObjectState,
		};

		expect(
			calcStateRotatedBounds(
				movedObjects["group-1"] as GroupState,
				movedObjects,
			),
		).toEqual(stateBounds);
	});

	it("gives a connector no box", () => {
		const { stateBounds } = measureBothSides(
			[
				turnedRect,
				{
					id: "rect-2",
					type: "rect",
					x: 400,
					y: 0,
					width: 10,
					height: 10,
				} as unknown as ObjectDoc,
				{
					id: "connector-1",
					type: "connector",
					source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
					target: { owner: { id: "rect-2" }, anchor: { kind: "center" } },
				} as unknown as ObjectDoc,
			],
			"connector-1",
		);

		expect(stateBounds).toBeNull();
	});
});
