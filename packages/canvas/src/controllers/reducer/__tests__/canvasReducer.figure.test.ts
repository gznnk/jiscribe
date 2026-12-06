import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import type { FigureState } from "../../../states/objects/primitives/figure/FigureState";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/** A figure in a flow as the reducer runs it. */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const dispatch = (
	state: CanvasControllerState,
	...actions: CanvasAction[]
): CanvasControllerState => actions.reduce(reducer, state);

// The flow is 300 wide at (0, 0), default padding 24 and gap 16: the room inside
// runs from x 24, 252 wide, and the first child's top is at y 24.
const INNER_LEFT = 24;
const INNER_WIDTH = 252;
const CONTENT_TOP = 24;
const GAP = 16;

/**
 * Flow `f` holding, top to bottom, the figure `fig` (100 high, holding `s1`, `s2` and
 * the group `g` of `g1` and `g2`) and the text `b`; the rect `outside` at the root.
 */
const figureDoc = {
	version: 1,
	root: [
		{
			id: "f",
			type: "flow",
			x: 0,
			y: 0,
			width: 300,
			children: [
				{
					id: "fig",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 100,
					children: [
						rectDoc("s1", 40, 40, 20),
						rectDoc("s2", 80, 40, 20),
						{
							id: "g",
							type: "group",
							children: [
								rectDoc("g1", 120, 40, 20),
								rectDoc("g2", 160, 40, 20),
							],
						},
					],
				},
				{ id: "b", type: "text", x: 0, y: 0, text: "Below" },
			],
		},
		rectDoc("outside", 400, 0, 40),
	],
} as unknown as CanvasDoc;

type Edges = { left: number; right: number; top: number; bottom: number };

const edgesOf = (state: CanvasControllerState, id: string): Edges => {
	const { cx, cy, width, height } = state.objects[id] as unknown as {
		cx: number;
		cy: number;
		width: number;
		height: number;
	};
	return {
		left: cx - width / 2,
		right: cx + width / 2,
		top: cy - height / 2,
		bottom: cy + height / 2,
	};
};

const NO_MODS = { shift: false, alt: false, ctrl: true, meta: false };

const drag = (
	type: "dragStart" | "drag" | "dragEnd",
	target: Record<string, unknown>,
	start: { x: number; y: number },
	last: { x: number; y: number },
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			...target,
			start,
			last,
			clientLast: last,
			delta: { x: last.x - start.x, y: last.y - start.y },
			clientDelta: { x: last.x - start.x, y: last.y - start.y },
			mods: NO_MODS,
		},
	}) as unknown as CanvasAction;

const dragThrough = (
	state: CanvasControllerState,
	target: Record<string, unknown>,
	start: { x: number; y: number },
	last: { x: number; y: number },
): CanvasControllerState =>
	dispatch(
		state,
		drag("dragStart", target, start, start),
		drag("drag", target, start, last),
		drag("dragEnd", target, start, last),
	);

const loaded = createTestState(figureDoc);
const selecting = (ids: string[]) =>
	createTestState(figureDoc, { selection: selectionOf(ids) });
const run = (state: CanvasControllerState, commandId: string) =>
	dispatch(state, { type: "COMMAND", commandId });
const canRun = (state: CanvasControllerState, commandId: string) =>
	registries.command.get(commandId)?.canExecute?.(state, registries) ?? true;
const childIdsOf = (state: CanvasControllerState, id: string) =>
	(state.objects[id] as unknown as FigureState | FlowState).childIds;

describe("canvasReducer: a figure on load", () => {
	it("fills the flow's inner width, stacked like any child, what it holds where the file puts it", () => {
		expect(edgesOf(loaded, "fig")).toEqual({
			left: INNER_LEFT,
			right: INNER_LEFT + INNER_WIDTH,
			top: CONTENT_TOP,
			bottom: CONTENT_TOP + 100,
		});
		expect(edgesOf(loaded, "b").top).toBe(CONTENT_TOP + 100 + GAP);
		// Shapes are in world coordinates, moved along with the figure as it was stacked.
		expect(edgesOf(loaded, "s2").left - edgesOf(loaded, "s1").left).toBe(40);
	});

	it("shows the size row a point type goes without, beside its position", () => {
		const layout = registries.propertyPanel
			.getSections("figure")
			.find(({ id }) => id === "layout");
		expect(layout?.items.map(({ type }) => type)).toEqual(["position", "size"]);
	});

	it("offers its bottom handle alone", () => {
		expect(
			registries.objectTransformHandles.resolve(loaded.objects.fig),
		).toEqual({ resize: "bottom" });
	});
});

describe("canvasReducer: resizing a figure", () => {
	it("takes a height dragged from its bottom, restacking what is below and leaving what it holds", () => {
		const fig = edgesOf(loaded, "fig");
		const released = dragThrough(
			selecting(["fig"]),
			{
				targetKind: "control",
				targetId: "transform",
				targetAction: "resize:bottomCenter",
			},
			{ x: 150, y: fig.bottom },
			{ x: 150, y: fig.bottom + 60 },
		);
		expect(edgesOf(released, "fig")).toEqual({
			...fig,
			bottom: fig.bottom + 60,
		});
		expect(edgesOf(released, "b").top).toBe(edgesOf(loaded, "b").top + 60);
		expect(released.objects.s1).toEqual(loaded.objects.s1);
	});

	it("takes a stated height from the sidebar, and no width, x or y", () => {
		const state = selecting(["fig"]);
		const update = (property: "x" | "y" | "width" | "height", value: number) =>
			dispatch(state, {
				type: "TRANSFORM_PROPERTY_UPDATE",
				property,
				value,
				commit: true,
			});
		for (const property of ["x", "y", "width"] as const) {
			expect(update(property, 300)).toBe(state);
		}
		const taller = update("height", 150);
		expect(edgesOf(taller, "fig").bottom - edgesOf(taller, "fig").top).toBe(
			150,
		);
		expect(edgesOf(taller, "b").top).toBe(edgesOf(loaded, "b").top + 50);
	});

	it("is not moved by a drag", () => {
		const state = selecting(["fig"]);
		const released = dragThrough(
			state,
			{ targetKind: "object", targetId: "fig" },
			{ x: 100, y: 30 },
			{ x: 160, y: 200 },
		);
		expect(released.objects).toBe(state.objects);
	});
});

describe("canvasReducer: what a figure holds", () => {
	it("moves freely, past the figure's box, and the flow stays as it was", () => {
		// Released with the pointer in the figure's box, so the shape stays in it.
		const released = dragThrough(
			selecting(["s1"]),
			{ targetKind: "object", targetId: "s1" },
			{ x: 50, y: 60 },
			{ x: 90, y: 120 },
		);
		expect(edgesOf(released, "s1").left - edgesOf(loaded, "s1").left).toBe(40);
		expect(edgesOf(released, "s1").top - edgesOf(loaded, "s1").top).toBe(60);
		expect(edgesOf(released, "s1").bottom).toBeGreaterThan(
			edgesOf(released, "fig").bottom,
		);
		expect(released.objects.s1.parentId).toBe("fig");
		expect(edgesOf(released, "fig")).toEqual(edgesOf(loaded, "fig"));
		expect(edgesOf(released, "b")).toEqual(edgesOf(loaded, "b"));
	});

	it("groups and ungroups inside the figure, which a figure itself does not", () => {
		expect(canRun(selecting(["s1", "s2"]), "group")).toBe(true);
		expect(canRun(selecting(["s1", "g"]), "group")).toBe(true);
		expect(canRun(selecting(["s1", "g1"]), "group")).toBe(true);
		expect(canRun(selecting(["g"]), "ungroup")).toBe(true);
		expect(canRun(selecting(["fig", "b"]), "group")).toBe(false);
		expect(canRun(selecting(["s1", "outside"]), "group")).toBe(false);
		expect(canRun(selecting(["fig"]), "ungroup")).toBe(false);

		const grouped = run(selecting(["s1", "s2"]), "group");
		const [groupId] = childIdsOf(grouped, "fig").filter((id) => id !== "g");
		expect(childIdsOf(grouped, "fig")).toHaveLength(2);
		expect(childIdsOf(grouped, groupId)).toEqual(["s1", "s2"]);
		expect(grouped.objects[groupId].parentId).toBe("fig");
		const ungrouped = run(selecting(["g"]), "ungroup");
		expect(childIdsOf(ungrouped, "fig")).toEqual(["s1", "s2", "g1", "g2"]);
		expect(childIdsOf(ungrouped, "f")).toEqual(["fig", "b"]);
	});

	it("goes with the figure when it is deleted, and the stack closes up", () => {
		const deleted = run(selecting(["fig"]), "delete");
		for (const id of ["fig", "s1", "s2", "g", "g1", "g2"]) {
			expect(deleted.objects[id]).toBeUndefined();
		}
		expect(edgesOf(deleted, "b").top).toBe(CONTENT_TOP);
	});

	it("is duplicated into the same figure, the copy drawn over it", () => {
		const duplicated = run(selecting(["s1"]), "duplicate");
		const figChildIds = childIdsOf(duplicated, "fig");
		expect(figChildIds).toHaveLength(4);
		expect(figChildIds.slice(0, 2)).toEqual(["s1", figChildIds[1]]);
		expect(duplicated.objects[figChildIds[1]]).toMatchObject({
			type: "rect",
			parentId: "fig",
		});
		expect(childIdsOf(duplicated, "f")).toEqual(["fig", "b"]);
	});

	it("is laid out and reordered as anywhere, the figure staying put", () => {
		const shapes = ["s1", "s2", "g"];
		expect(canRun(selecting(shapes), "layoutTopToBottom")).toBe(true);
		expect(canRun(selecting(["s1"]), "bringToFront")).toBe(true);
		const laidOut = run(selecting(shapes), "layoutTopToBottom");
		expect(edgesOf(laidOut, "s1")).not.toEqual(edgesOf(loaded, "s1"));
		expect(childIdsOf(laidOut, "fig")).toEqual(["s1", "s2", "g"]);
		const reordered = run(selecting(["s1"]), "bringToFront");
		expect(childIdsOf(reordered, "fig")).toEqual(["s2", "g", "s1"]);
		for (const state of [laidOut, reordered]) {
			expect(edgesOf(state, "fig")).toEqual(edgesOf(loaded, "fig"));
			expect(childIdsOf(state, "f")).toEqual(["fig", "b"]);
		}
	});

	it("is duplicated with the figure, the copy put right after it in the flow", () => {
		const duplicated = run(selecting(["fig"]), "duplicate");
		const childIds = childIdsOf(duplicated, "f");
		expect(childIds).toHaveLength(3);
		const copy = duplicated.objects[childIds[1]] as unknown as FigureState;
		expect(copy.type).toBe("figure");
		expect(copy.childIds).toHaveLength(3);
		expect(edgesOf(duplicated, childIds[1]).top).toBe(
			edgesOf(duplicated, "fig").bottom + GAP,
		);
	});
});
