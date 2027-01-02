import { createCanvasParser, type CanvasDoc } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { testReducerRegistries } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import { canvasToDoc } from "../../../states/canvas/CanvasMapper";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

const canvasReducer = createCanvasReducer(testReducerRegistries);

/** Two 100x100 rects side by side, joined center to center: left (0, 0), right (300, 0). */
const joinedCentersDoc: CanvasDoc = {
	version: 1,
	root: [
		rectDoc("left", 0, 0, 100),
		rectDoc("right", 300, 0, 100),
		{
			id: "conn-1",
			type: "connector",
			source: { owner: { id: "left" }, anchor: { kind: "center" } },
			target: { owner: { id: "right" }, anchor: { kind: "center" } },
		},
	],
} as unknown as CanvasDoc;

const START: Point = { x: 50, y: 50 };

/** One step of dragging conn-1's source handle, the cursor at `last`. */
const dragSource = (
	type: "pressed" | "dragStart" | "drag" | "dragEnd",
	last: Point,
): CanvasAction => {
	const delta = { x: last.x - START.x, y: last.y - START.y };
	return {
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			time: 0,
			pointerType: "mouse",
			targetKind: "control",
			targetId: "conn-1",
			targetAction: "endpoint:source",
			start: START,
			last,
			clientStart: START,
			clientLast: last,
			delta,
			clientDelta: delta,
			getHovered: () => [],
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		},
	} as unknown as CanvasAction;
};

/** Not the shared `applyActions`: it freezes each state, which a drag's copy-on-write objects refuse. */
const applyInOrder = (
	state: CanvasControllerState,
	actions: CanvasAction[],
): CanvasControllerState => actions.reduce(canvasReducer, state);

const connectorOf = (state: CanvasControllerState): ConnectorState =>
	state.objects["conn-1"] as ConnectorState;

describe("canvasReducer / re-attaching a connector that stands on a center", () => {
	const dragged = applyInOrder(createTestState(joinedCentersDoc), [
		{ type: "SET_SELECTION", ids: ["conn-1"] },
		dragSource("pressed", START),
		dragSource("dragStart", { x: 56, y: 50 }),
		dragSource("drag", { x: 350, y: 3 }),
	]);

	it("saves a document that opens again when both ends come to one shape", () => {
		const dropped = applyInOrder(dragged, [
			dragSource("dragEnd", { x: 350, y: 3 }),
		]);

		expect(connectorOf(dropped).source.owner?.id).toBe("right");
		expect(connectorOf(dropped).target.owner?.id).toBe("right");
		const savedText = JSON.stringify(
			canvasToDoc(dropped, testReducerRegistries.objectMapper),
		);
		expect(createCanvasParser().parse(savedText).kind).toBe("ok");
	});

	it("puts the other end back on the center once the drag leaves its shape", () => {
		expect(connectorOf(dragged).target.anchor.kind).not.toBe("center");

		const left = applyInOrder(dragged, [
			dragSource("drag", { x: 200, y: 300 }),
		]);

		expect(connectorOf(left).target.anchor).toEqual({ kind: "center" });
	});
});
