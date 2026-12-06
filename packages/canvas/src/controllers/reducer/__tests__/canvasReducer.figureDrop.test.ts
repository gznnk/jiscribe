import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import type { FigureState } from "../../../states/objects/primitives/figure/FigureState";
import { clickPlacedPlugin } from "../../__tests__/support/clickPlacedPlugin";
import type { CanvasControllerState } from "../../CanvasTypes";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";
import { createInitialControllerState } from "../createInitialControllerState";

/** Dropping shapes into and out of a figure, by a move drag and by a stencil. */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const dispatch = (
	state: CanvasControllerState,
	...actions: CanvasAction[]
): CanvasControllerState => actions.reduce(reducer, state);

/**
 * Flow `f` holding the figure `fig` (100 high, holding `s1` inside its box and
 * `far` below it) and the empty figure `fig2`; at the root the rects `top` and
 * `top2` joined by the connector `link`, and the group `g` of `g1` and `g2`.
 */
const dropDoc = {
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
					children: [rectDoc("s1", 40, 40, 20), rectDoc("far", 40, 400, 20)],
				},
				{
					id: "fig2",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 100,
					children: [],
				},
			],
		},
		rectDoc("top", 400, 0, 40),
		rectDoc("top2", 500, 0, 40),
		{
			id: "link",
			type: "connector",
			source: { owner: { id: "top" }, anchor: { kind: "center" } },
			target: { owner: { id: "top2" }, anchor: { kind: "center" } },
		},
		{
			id: "g",
			type: "group",
			children: [rectDoc("g1", 600, 0, 20), rectDoc("g2", 640, 0, 20)],
		},
	],
} as unknown as CanvasDoc;

type Point = { x: number; y: number };

const frameOf = (state: CanvasControllerState, id: string) => {
	const { cx, cy, width, height } = state.objects[id] as unknown as {
		cx: number;
		cy: number;
		width: number;
		height: number;
	};
	return { cx, cy, width, height };
};

const centerOf = (state: CanvasControllerState, id: string): Point => {
	const { cx, cy } = frameOf(state, id);
	return { x: cx, y: cy };
};

const childIdsOf = (state: CanvasControllerState, id: string) =>
	(state.objects[id] as unknown as FigureState).childIds;

// Ctrl keeps snapping out of the way, so a drag moves by exactly its delta.
const NO_SNAP = { shift: false, alt: false, ctrl: true, meta: false };

const gesture = (
	type: "dragStart" | "drag" | "dragEnd",
	target: Record<string, unknown>,
	start: Point,
	last: Point,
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
			mods: NO_SNAP,
		},
	}) as unknown as CanvasAction;

/** Drags from `start` through each of `points`, releasing at the last. */
const dragThrough = (
	state: CanvasControllerState,
	target: Record<string, unknown>,
	start: Point,
	...points: Point[]
): CanvasControllerState =>
	dispatch(
		state,
		gesture("dragStart", target, start, start),
		...points.map((point) => gesture("drag", target, start, point)),
		gesture("dragEnd", target, start, points[points.length - 1]),
	);

const loaded = createTestState(dropDoc);
const selecting = (ids: string[]) =>
	createTestState(dropDoc, { selection: selectionOf(ids) });
const onObject = (id: string) => ({ targetKind: "object", targetId: id });
const figCenter = centerOf(loaded, "fig");
const fig2Center = centerOf(loaded, "fig2");
const OUTSIDE: Point = { x: 900, y: 600 };

/** Drags the selection `ids` by pressing `pressedId`'s centre and releasing at `to`. */
const dropAt = (ids: string[], pressedId: string, to: Point) =>
	dragThrough(
		selecting(ids),
		onObject(pressedId),
		centerOf(loaded, pressedId),
		to,
	);

describe("canvasReducer: dropping by a move drag", () => {
	it("puts a top-level shape released over a figure into it, on top of what it holds, where it was let go", () => {
		const released = dropAt(["top"], "top", figCenter);

		expect(childIdsOf(released, "fig")).toEqual(["s1", "far", "top"]);
		expect(released.objects.top.parentId).toBe("fig");
		expect(released.rootIds).not.toContain("top");
		expect(centerOf(released, "top")).toEqual(figCenter);
		expect(released.commitVersion).toBe(loaded.commitVersion + 1);
	});

	it("takes a shape a figure holds out to the top level when released in no figure", () => {
		const released = dropAt(["s1"], "s1", OUTSIDE);

		expect(childIdsOf(released, "fig")).toEqual(["far"]);
		expect(released.objects.s1.parentId).toBeUndefined();
		expect(released.rootIds[released.rootIds.length - 1]).toBe("s1");
		expect(centerOf(released, "s1")).toEqual(OUTSIDE);
	});

	it("moves a shape from one figure to another", () => {
		const released = dropAt(["s1"], "s1", fig2Center);

		expect(childIdsOf(released, "fig")).toEqual(["far"]);
		expect(childIdsOf(released, "fig2")).toEqual(["s1"]);
		expect(released.objects.s1.parentId).toBe("fig2");
	});

	it("keeps a shape released in its own figure where it is in the order", () => {
		const released = dropAt(["s1"], "s1", {
			x: figCenter.x + 30,
			y: figCenter.y,
		});

		expect(childIdsOf(released, "fig")).toEqual(["s1", "far"]);
		expect(released.objects.s1.parentId).toBe("fig");
	});

	it("appends what it moves in back-to-front order, leaving a connector at the top level", () => {
		const released = dropAt(["top2", "link", "top"], "top", figCenter);

		expect(childIdsOf(released, "fig")).toEqual(["s1", "far", "top", "top2"]);
		expect(released.rootIds).toEqual(["f", "link", "g"]);
		expect(released.objects.link.parentId).toBeUndefined();
	});

	it("moves a group whole, its members staying in it", () => {
		const released = dropAt(["g"], "g1", figCenter);

		expect(childIdsOf(released, "fig")).toEqual(["s1", "far", "g"]);
		expect(released.objects.g.parentId).toBe("fig");
		expect(released.objects.g1.parentId).toBe("g");
	});

	it("leaves a group's member selected by drilling down in its group, outlining nothing", () => {
		const state = selecting(["g1"]);
		const midDrag = dispatch(
			state,
			gesture(
				"dragStart",
				onObject("g1"),
				centerOf(state, "g1"),
				centerOf(state, "g1"),
			),
			gesture("drag", onObject("g1"), centerOf(state, "g1"), figCenter),
		);
		expect(midDrag.drag).toMatchObject({ kind: "move" });
		expect(midDrag.drag).not.toHaveProperty("figureDrop");

		const released = dropAt(["g1"], "g1", figCenter);
		expect(released.objects.g1.parentId).toBe("g");
		expect(childIdsOf(released, "fig")).toEqual(["s1", "far"]);
	});

	it("puts nothing in a figure while the selection holds a flow, which carries its figures", () => {
		const state = selecting(["f", "top"]);
		const start = centerOf(state, "top");
		const midDrag = dispatch(
			state,
			gesture("dragStart", onObject("top"), start, start),
			gesture("drag", onObject("top"), start, figCenter),
		);
		expect(midDrag.drag).not.toHaveProperty("figureDrop");

		const released = dispatch(
			midDrag,
			gesture("dragEnd", onObject("top"), start, figCenter),
		);
		expect(released.objects.top.parentId).toBeUndefined();
		expect(childIdsOf(released, "fig")).toEqual(["s1", "far"]);
	});

	it("leaves a shape in its figure when the drag brings it back to where it started", () => {
		const start = centerOf(loaded, "far");
		// `far` lies below its figure's box, so the release point is in no figure.
		expect(start.y).toBeGreaterThan(frameOf(loaded, "fig2").cy + 50);

		const released = dragThrough(
			selecting(["far"]),
			onObject("far"),
			start,
			OUTSIDE,
			start,
		);

		expect(released.objects.far.parentId).toBe("fig");
		expect(childIdsOf(released, "fig")).toEqual(["s1", "far"]);
	});

	it("is undone in one step, the place and the figure together", () => {
		const released = dropAt(["top"], "top", figCenter);
		const undone = dispatch(released, { type: "COMMAND", commandId: "undo" });

		expect(undone.rootIds).toEqual(loaded.rootIds);
		expect(childIdsOf(undone, "fig")).toEqual(["s1", "far"]);
		expect(undone.objects.top).toEqual(loaded.objects.top);
	});

	it("keeps the figure's height and the flow's stack", () => {
		const released = dropAt(["top"], "top", figCenter);

		expect(frameOf(released, "fig")).toEqual(frameOf(loaded, "fig"));
		expect(frameOf(released, "fig2")).toEqual(frameOf(loaded, "fig2"));
	});

	it("names the figure under the pointer on every frame, and none outside every figure", () => {
		const start = centerOf(loaded, "top");
		const dragStarted = dispatch(
			selecting(["top"]),
			gesture("dragStart", onObject("top"), start, start),
		);
		const targetOf = (state: CanvasControllerState) =>
			state.drag?.kind === "move" ? state.drag.figureDrop : undefined;
		expect(targetOf(dragStarted)?.figureId).toBeNull();
		expect(
			targetOf(dragStarted)?.boxes.map(({ figureId }) => figureId),
		).toEqual(["fig", "fig2"]);

		const overFig = dispatch(
			dragStarted,
			gesture("drag", onObject("top"), start, figCenter),
		);
		expect(targetOf(overFig)?.figureId).toBe("fig");

		const stillOverFig = dispatch(
			overFig,
			gesture("drag", onObject("top"), start, {
				x: figCenter.x + 1,
				y: figCenter.y,
			}),
		);
		expect(targetOf(stillOverFig)).toBe(targetOf(overFig));

		const outside = dispatch(
			stillOverFig,
			gesture("drag", onObject("top"), start, OUTSIDE),
		);
		expect(targetOf(outside)?.figureId).toBeNull();
	});

	it("follows the pointer on a frame that moves nothing, held by the axis lock", () => {
		const start = centerOf(loaded, "top");
		const shifted = (type: "drag", last: Point): CanvasAction => {
			const action = gesture(type, onObject("top"), start, last) as unknown as {
				gesture: { mods: typeof NO_SNAP };
			};
			return {
				...action,
				gesture: { ...action.gesture, mods: { ...NO_SNAP, shift: true } },
			} as unknown as CanvasAction;
		};
		// Locked to the horizontal axis, a pointer moving down into the figure's
		// box moves nothing more.
		const aboveFig = { x: figCenter.x, y: 10 };
		const locked = dispatch(
			selecting(["top"]),
			gesture("dragStart", onObject("top"), start, start),
			shifted("drag", aboveFig),
		);
		expect(
			locked.drag?.kind === "move"
				? locked.drag.figureDrop?.figureId
				: undefined,
		).toBeNull();
		const intoFig = dispatch(
			locked,
			shifted("drag", { x: figCenter.x, y: 30 }),
		);
		expect(intoFig.objects).toBe(locked.objects);
		expect(
			intoFig.drag?.kind === "move"
				? intoFig.drag.figureDrop?.figureId
				: undefined,
		).toBe("fig");
	});
});

describe("canvasReducer: the front-most figure takes the drop", () => {
	const flowOf = (flowId: string, figureId: string) => ({
		id: flowId,
		type: "flow",
		x: 0,
		y: 0,
		width: 300,
		children: [
			{
				id: figureId,
				type: "figure",
				x: 0,
				y: 0,
				width: 10,
				height: 100,
				children: [],
			},
		],
	});
	const overlapping = {
		version: 1,
		root: [
			flowOf("back", "backFig"),
			flowOf("front", "frontFig"),
			rectDoc("top", 400, 0, 40),
		],
	} as unknown as CanvasDoc;

	it("puts the shape in the figure drawn over the other", () => {
		const state = createTestState(overlapping, {
			selection: selectionOf(["top"]),
		});
		const released = dragThrough(
			state,
			onObject("top"),
			centerOf(state, "top"),
			centerOf(state, "backFig"),
		);
		expect(childIdsOf(released, "frontFig")).toEqual(["top"]);
		expect(childIdsOf(released, "backFig")).toEqual([]);
	});
});

describe("canvasReducer: a stencil dropped on a figure", () => {
	const stencilRegistries = createCanvasRegistries({
		plugins: [clickPlacedPlugin],
	});
	const stencilReducer = createCanvasReducer(stencilRegistries);
	const stencilDispatch = (
		state: CanvasControllerState,
		...actions: CanvasAction[]
	): CanvasControllerState => actions.reduce(stencilReducer, state);
	const initial = createInitialControllerState(dropDoc, stencilRegistries);
	const onStencil = (presetId: string) => ({
		targetKind: "menu",
		targetId: "stencil-library",
		targetAction: `item:${presetId}`,
	});
	const addedId = (
		before: CanvasControllerState,
		after: CanvasControllerState,
	) =>
		Object.keys(after.objects).find((id) => !(id in before.objects)) as string;

	it("lands in the figure the viewport centre is in when placed by a click", () => {
		const state = {
			...initial,
			// The centre, (150, 74), is in `fig` (24..276 by 24..124).
			viewport: {
				...initial.viewport,
				minX: 0,
				minY: 0,
				width: 300,
				height: 148,
				zoom: 1,
			},
		};
		const placed = stencilDispatch(state, {
			type: "GESTURE",
			gesture: {
				...(
					gesture(
						"dragEnd",
						onStencil("pin"),
						figCenter,
						figCenter,
					) as unknown as { gesture: object }
				).gesture,
				type: "click",
			},
		} as unknown as CanvasAction);
		const id = addedId(state, placed);

		expect(childIdsOf(placed, "fig")).toEqual(["s1", "far", id]);
		expect(placed.rootIds).not.toContain(id);
		expect(placed.selection.objectIds).toEqual([id]);
	});

	it("lands in the figure the ghost is over when dragged from the library, outlining it on the way", () => {
		const midDrag = stencilDispatch(
			initial,
			gesture("dragStart", onStencil("rect"), OUTSIDE, OUTSIDE),
			gesture("drag", onStencil("rect"), OUTSIDE, fig2Center),
		);
		expect(
			midDrag.drag?.kind === "stencil"
				? midDrag.drag.figureDrop?.figureId
				: undefined,
		).toBe("fig2");

		const placed = stencilDispatch(
			midDrag,
			gesture("dragEnd", onStencil("rect"), OUTSIDE, fig2Center),
		);
		const id = addedId(initial, placed);
		expect(childIdsOf(placed, "fig2")).toEqual([id]);
		expect(placed.objects[id].parentId).toBe("fig2");
		expect(placed.commitVersion).toBe(initial.commitVersion + 1);
	});

	it("lands at the top level when dropped in no figure", () => {
		const placed = stencilDispatch(
			initial,
			gesture("dragStart", onStencil("rect"), OUTSIDE, OUTSIDE),
			gesture("drag", onStencil("rect"), OUTSIDE, OUTSIDE),
			gesture("dragEnd", onStencil("rect"), OUTSIDE, OUTSIDE),
		);
		const id = addedId(initial, placed);
		expect(placed.rootIds[placed.rootIds.length - 1]).toBe(id);
		expect(placed.objects[id].parentId).toBeUndefined();
	});

	it("lands a flow at the top level wherever it is dropped, outlining nothing", () => {
		const flowRegistries = createCanvasRegistries();
		flowRegistries.stencil.register({
			id: "flow-stencil",
			objectType: "flow",
			label: "Flow",
			icon: () => null,
		});
		const flowReducer = createCanvasReducer(flowRegistries);
		const state = createInitialControllerState(dropDoc, flowRegistries);
		const midDrag = [
			gesture("dragStart", onStencil("flow-stencil"), figCenter, figCenter),
			gesture("drag", onStencil("flow-stencil"), figCenter, figCenter),
		].reduce(flowReducer, state);
		expect(midDrag.drag).toMatchObject({ kind: "stencil" });
		expect(midDrag.drag).not.toHaveProperty("figureDrop");

		const placed = flowReducer(
			midDrag,
			gesture("dragEnd", onStencil("flow-stencil"), figCenter, figCenter),
		);
		const id = addedId(state, placed);
		expect(placed.rootIds).toContain(id);
		expect(childIdsOf(placed, "fig")).toEqual(["s1", "far"]);
	});

	it("puts a shape drawn by a drag into the figure the centre of its bounds is in", () => {
		const armed: CanvasControllerState = {
			...initial,
			mode: {
				kind: "draw",
				preset: stencilRegistries.stencil.get("rect")!,
			},
		};
		const from = { x: figCenter.x - 20, y: figCenter.y - 20 };
		// The pointer ends outside the figure; the centre of the bounds is inside.
		const to = { x: figCenter.x + 20, y: figCenter.y + 80 };
		const midDraw = stencilDispatch(
			armed,
			gesture("dragStart", { targetKind: "canvas" }, from, from),
			gesture("drag", { targetKind: "canvas" }, from, to),
		);
		expect(
			midDraw.drag?.kind === "draw"
				? midDraw.drag.figureDrop?.figureId
				: undefined,
		).toBe("fig");

		const drawn = stencilDispatch(
			midDraw,
			gesture("dragEnd", { targetKind: "canvas" }, from, to),
		);
		const id = addedId(initial, drawn);
		expect(childIdsOf(drawn, "fig")).toEqual(["s1", "far", id]);
	});
});
