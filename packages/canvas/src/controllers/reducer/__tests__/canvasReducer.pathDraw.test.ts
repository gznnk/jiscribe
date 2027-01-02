import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { applyActions, testReducerRegistries } from "./support/dispatch";
import { twoRectsDoc } from "./support/fixtures";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { CanvasAction } from "../CanvasActions";

/**
 * Placing a polyline's vertices one click at a time, through the whole reducer:
 * the gestures, the settling and the history after them.
 */

/** Two rects on the canvas and the polyline tool armed, as the StencilLibrary leaves it. */
const armedState = (): CanvasControllerState => {
	const preset = testReducerRegistries.stencil.get("polyline");
	if (!preset) {
		throw new Error("no polyline preset");
	}
	return createTestState(twoRectsDoc, { mode: { kind: "draw", preset } });
};

/** A mouse gesture on the background at `last`. */
const gesture = (
	type: "click" | "doubleClick" | "hover",
	last: Point,
	targetKind = "canvas",
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: type === "hover" ? -1 : 0,
			pointerType: "mouse",
			targetKind,
			targetId: targetKind,
			start: last,
			last,
			clientLast: last,
			delta: { x: 0, y: 0 },
			clientDelta: { x: 0, y: 0 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		},
	}) as unknown as CanvasAction;

/** Two vertices placed, far from the rects so nothing snaps. */
const drawingState = (
	armed: CanvasControllerState = armedState(),
): CanvasControllerState =>
	applyActions(armed, [
		gesture("click", { x: 500, y: 500 }),
		gesture("click", { x: 700, y: 520 }),
	]);

describe("canvasReducer - drawing a path vertex by vertex", () => {
	it("records one history entry for the whole path, when it is finished", () => {
		const armed = armedState();
		const drawing = drawingState(armed);
		expect(drawing.history).toBe(armed.history);
		expect(drawing.commitVersion).toBe(armed.commitVersion);

		const finished = applyActions(drawing, [
			gesture("click", { x: 650, y: 700 }),
			gesture("doubleClick", { x: 650, y: 700 }),
		]);

		expect(finished.history.past).toHaveLength(armed.history.past.length + 1);
		const placedId = finished.rootIds[finished.rootIds.length - 1];
		expect(finished.selection.objectIds).toEqual([placedId]);
		expect(
			(finished.objects[placedId] as ObjectState & { points: Point[] }).points,
		).toEqual([
			{ x: 500, y: 500 },
			{ x: 700, y: 520 },
			{ x: 650, y: 700 },
		]);
		expect(finished.mode.kind).toBe("normal");
	});

	describe("a hover", () => {
		it("moves only the rubber band: the mode, the objects and the history stay the same objects", () => {
			const drawing = drawingState();

			const hovered = applyActions(drawing, [
				gesture("hover", { x: 600, y: 650 }),
			]);

			expect(hovered.pathPreview?.point).toEqual({ x: 600, y: 650 });
			expect(hovered.mode).toBe(drawing.mode);
			expect(hovered.objects).toBe(drawing.objects);
			expect(hovered.selection).toBe(drawing.selection);
			expect(hovered.history).toBe(drawing.history);
			expect(hovered.saveRequest).toBe(drawing.saveRequest);
		});

		it("returns the state itself when it changes nothing", () => {
			const drawing = drawingState();
			expect(
				applyActions(drawing, [gesture("hover", { x: 600, y: 650 }, "menu")]),
			).toBe(drawing);

			const armed = armedState();
			expect(applyActions(armed, [gesture("hover", { x: 600, y: 650 })])).toBe(
				armed,
			);
		});
	});
});
