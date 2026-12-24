import { PolygonFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../../../states/objects/primitives/group/GroupState";
import { MIN_GROUP_DIMENSION } from "../../../../../../states/utils/groupDimensions";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { readAllowedSelectionTransforms } from "../../../../../utils/readAllowedSelectionTransforms";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import { TransformControlHandler } from "../TransformControlHandler";
import { MIN_RESIZE_DIMENSION } from "../utils/enforceResizeDimensions";

const registries = createTestRegistries();

const makeRect = (
	id: string,
	cx: number,
	cy: number,
	width: number,
	height: number,
	parentId?: string,
): ObjectState =>
	({
		id,
		type: "rect",
		parentId,
		cx,
		cy,
		width,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as ObjectState;

const makeGroup = (
	id: string,
	childIds: string[],
	frame: { cx: number; cy: number; width: number; height: number },
): GroupState =>
	({
		id,
		type: "group",
		childIds,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		...frame,
	}) as unknown as GroupState;

/**
 * Builds the minimal controller state needed to drive a resize drag:
 * a single selected group "g" (100x100 at center 50,50) with one child rect.
 */
const makeGroupResizeState = (): CanvasControllerState => {
	const group = makeGroup("g", ["a"], {
		cx: 50,
		cy: 50,
		width: 100,
		height: 100,
	});
	const child = makeRect("a", 50, 50, 100, 100, "g");
	const objects: Record<string, ObjectState> = {
		g: group as unknown as ObjectState,
		a: child,
	};
	const viewport = { minX: 0, minY: 0, width: 1000, height: 800, zoom: 1 };

	return {
		registries,
		objects,
		rootIds: ["g"],
		selection: selectionOf(["g"]),
		viewport,
		multiSelectGroup: null,
		drag: {
			kind: "inert",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects,
				keyPoints: {},
				bboxes: {},
				bboxEntries: [],
				snapCandidates: { x: [], y: [] },
				selection: selectionOf(["g"]),
				selectedIdsWithDescendants: new Set(["g", "a"]),
				allowedSelectionTransforms: readAllowedSelectionTransforms(objects, [
					"g",
				]),
				multiSelectGroup: null,
				viewport,
			},
		},
	} as unknown as CanvasControllerState;
};

/**
 * Build a state during a resize drag on a single selected rect. Set
 * snapCandidates to null to disable inter-object snapping.
 */
const makeDragState = (): CanvasControllerState => {
	const rect = makeRect("rect-1", 50, 50, 100, 100);
	return {
		registries,
		objects: { "rect-1": rect },
		rootIds: ["rect-1"],
		selection: selectionOf(["rect-1"]),
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		drag: {
			kind: "inert",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects: { "rect-1": rect },
				keyPoints: {},
				snapCandidates: null,
				selection: selectionOf(["rect-1"]),
				selectedIdsWithDescendants: new Set(["rect-1"]),
				allowedSelectionTransforms: readAllowedSelectionTransforms(
					{ "rect-1": rect },
					["rect-1"],
				),
				multiSelectGroup: null,
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
			},
		},
	} as unknown as CanvasControllerState;
};

/**
 * A resize drag on a single selected rect (100x100 at center 50,50) carrying
 * the given frame overrides, the snapshot holding the same rect.
 */
const makeSingleRectDragState = (
	overrides: Record<string, unknown>,
): CanvasControllerState => {
	const base = makeDragState();
	const rect = {
		...base.objects["rect-1"],
		...overrides,
	} as unknown as ObjectState;
	const objects = { "rect-1": rect };
	return {
		...base,
		objects,
		drag: base.drag && {
			...base.drag,
			startSnapshot: { ...base.drag.startSnapshot, objects },
		},
	} as CanvasControllerState;
};

/** A drag on the given anchor with the cursor at (x, y). Ctrl skips snapping. */
const makeAnchorDragEvent = (
	anchor: string,
	x: number,
	y: number,
	shift = false,
): CanvasEvent =>
	({
		type: "drag",
		targetKind: "control",
		targetId: "transform",
		targetAction: `resize:${anchor}`,
		button: 0,
		mods: { ctrl: true, shift, alt: false, meta: false },
		last: { x, y },
	}) as unknown as CanvasEvent;

/** A drag on the bottomRight anchor with the cursor at (x, y). Ctrl skips snapping. */
const makeDragEvent = (x: number, y: number): CanvasEvent =>
	({
		type: "drag",
		targetKind: "control",
		targetId: "transform",
		targetAction: "resize:bottomRight",
		button: 0,
		mods: { ctrl: true, shift: false, alt: false, meta: false },
		last: { x, y },
	}) as unknown as CanvasEvent;

const makeDragEndEvent = (
	last: { x: number; y: number },
	targetAction = "resize:bottomRight",
): CanvasEvent =>
	({
		type: "dragEnd",
		targetKind: "control",
		targetId: "transform",
		targetAction,
		button: 0,
		last,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const makeDragStartEvent = (targetAction: string): CanvasEvent =>
	({
		type: "dragStart",
		targetKind: "control",
		targetId: "transform",
		targetAction,
		button: 0,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const rectOf = (state: CanvasControllerState) =>
	state.objects["rect-1"] as unknown as {
		cx: number;
		cy: number;
		width: number;
		height: number;
	};

/**
 * Recursively freeze a state so any mutation inside the handler throws
 * (strict mode). Guards the "handlers never mutate their input" contract.
 */
const deepFreeze = <T>(target: T): T => {
	if (target && typeof target === "object" && !Object.isFrozen(target)) {
		Object.freeze(target);
		for (const value of Object.values(target)) {
			deepFreeze(value);
		}
	}
	return target;
};

describe("TransformControlHandler", () => {
	describe("group resize minimum (GroupState invariant, issue #35)", () => {
		it("dragging the anchor onto the opposite corner cannot shrink a group to zero", () => {
			const handler = new TransformControlHandler();
			const state = makeGroupResizeState();

			// bottomRight anchor dragged exactly onto the topLeft corner (0,0):
			// the raw new width/height are 0 and must be floored, not committed
			const next = handler.handle(state, makeDragEvent(0, 0), registries);

			const group = next.objects["g"] as GroupState;
			expect(group.width).toBeGreaterThanOrEqual(MIN_GROUP_DIMENSION);
			expect(group.height).toBeGreaterThanOrEqual(MIN_GROUP_DIMENSION);

			// the child is scaled by end/start size — it must survive, not collapse to 0
			const child = next.objects["a"] as unknown as {
				cx: number;
				cy: number;
				width: number;
				height: number;
			};
			expect(child.width).toBeGreaterThan(0);
			expect(child.height).toBeGreaterThan(0);
			expect(Number.isFinite(child.cx)).toBe(true);
			expect(Number.isFinite(child.cy)).toBe(true);
		});

		it("a normal resize is not affected by the minimum floor", () => {
			const handler = new TransformControlHandler();
			const state = makeGroupResizeState();

			// bottomRight anchor dragged to (200, 150): width 200, height 150
			const next = handler.handle(state, makeDragEvent(200, 150), registries);

			const group = next.objects["g"] as GroupState;
			expect(group.width).toBeCloseTo(200);
			expect(group.height).toBeCloseTo(150);
		});
	});

	describe("single shape resize minimum", () => {
		const resizedRect = (
			overrides: Record<string, unknown>,
			event: CanvasEvent,
		) =>
			new TransformControlHandler().handle(
				makeSingleRectDragState(overrides),
				event,
				registries,
			).objects["rect-1"] as unknown as {
				cx: number;
				cy: number;
				width: number;
				height: number;
				scaleX: number;
				scaleY: number;
				minWidth?: number;
			};

		it("stops the right edge dragged onto the left one at MIN_RESIZE_DIMENSION", () => {
			const rect = resizedRect({}, makeAnchorDragEvent("rightCenter", 0, 50));

			expect(rect).toMatchObject({
				width: MIN_RESIZE_DIMENSION,
				height: 100,
				cx: MIN_RESIZE_DIMENSION / 2,
				cy: 50,
				scaleX: 1,
			});
		});

		it("stops the bottom edge dragged onto the top one at MIN_RESIZE_DIMENSION", () => {
			const rect = resizedRect({}, makeAnchorDragEvent("bottomCenter", 50, 0));

			expect(rect).toMatchObject({
				width: 100,
				height: MIN_RESIZE_DIMENSION,
				cy: MIN_RESIZE_DIMENSION / 2,
				scaleY: 1,
			});
		});

		it("stops a proportional (Shift) corner drag at the floor on both axes, unflipped", () => {
			const rect = resizedRect(
				{},
				makeAnchorDragEvent("bottomRight", 0, 0, true),
			);

			expect(rect).toMatchObject({
				width: MIN_RESIZE_DIMENSION,
				height: MIN_RESIZE_DIMENSION,
				cx: MIN_RESIZE_DIMENSION / 2,
				cy: MIN_RESIZE_DIMENSION / 2,
				scaleX: 1,
				scaleY: 1,
			});
		});

		it("keeps the fixed edge of a rotated shape where it was", () => {
			// Turned 90 degrees about (50, 50): the local right edge's middle is
			// at (50, 100) and the left edge's, which stays, at (50, 0).
			const rect = resizedRect(
				{ rotation: 90 },
				makeAnchorDragEvent("rightCenter", 50, 0),
			);

			expect(rect.width).toBeCloseTo(MIN_RESIZE_DIMENSION);
			expect(rect.height).toBeCloseTo(100);
			expect(rect.cx).toBeCloseTo(50);
			expect(rect.cy).toBeCloseTo(MIN_RESIZE_DIMENSION / 2);
		});

		it("still flips a shape whose edge is dragged past the opposite one", () => {
			const rect = resizedRect({}, makeAnchorDragEvent("rightCenter", -30, 50));

			expect(rect).toMatchObject({ width: 30, cx: -15, scaleX: -1 });
		});

		it("lifts an axis already at 0 to the floor when the other axis is resized", () => {
			const rect = resizedRect(
				{ height: 0 },
				makeAnchorDragEvent("rightCenter", 150, 50),
			);

			expect(rect.width).toBe(150);
			expect(rect.height).toBe(MIN_RESIZE_DIMENSION);
		});

		it("does not write the floor back to the shape as its minWidth", () => {
			const rect = resizedRect({}, makeAnchorDragEvent("rightCenter", 0, 50));

			expect(rect.minWidth).toBeUndefined();
		});
	});

	describe("handleDragStart", () => {
		it("names the axes a bottom-edge resize writes on the drag", () => {
			const handler = new TransformControlHandler();

			const next = handler.handle(
				makeDragState(),
				makeDragStartEvent("resize:bottomCenter"),
				registries,
			);

			expect(next.drag).toMatchObject({
				kind: "transform",
				resize: { axes: { height: "start" } },
			});
		});

		it("names no axes on the rotation knob", () => {
			const handler = new TransformControlHandler();

			const next = handler.handle(
				makeDragState(),
				makeDragStartEvent("rotation"),
				registries,
			);

			expect(next.drag?.kind).toBe("transform");
			expect(next.drag).not.toHaveProperty("resize");
		});

		it("keeps the poly rotation the rotation knob starts from in the snapshot", () => {
			const handler = new TransformControlHandler();
			const selectionPolyRotation = { objectId: "rect-1", rotation: 30 };

			const next = handler.handle(
				{ ...makeDragState(), selectionPolyRotation },
				makeDragStartEvent("rotation"),
				registries,
			);

			expect(next.drag?.startSnapshot.selectionPolyRotation).toBe(
				selectionPolyRotation,
			);
		});

		it("keeps no poly rotation in the snapshot of a resize", () => {
			const handler = new TransformControlHandler();

			const next = handler.handle(
				{
					...makeDragState(),
					selectionPolyRotation: { objectId: "rect-1", rotation: 30 },
				},
				makeDragStartEvent("resize:bottomCenter"),
				registries,
			);

			expect(next.drag?.startSnapshot).not.toHaveProperty(
				"selectionPolyRotation",
			);
		});
	});

	describe("handleDragEnd", () => {
		it("computes the final state from a deep-frozen input without mutating it", () => {
			const handler = new TransformControlHandler();
			const state = deepFreeze(makeDragState());

			// Drag the bottomRight anchor from (100, 100) to (150, 130):
			// the topLeft corner stays fixed at (0, 0)
			const next = handler.handle(
				state,
				makeDragEndEvent({ x: 150, y: 130 }),
				registries,
			);

			expect(rectOf(next)).toMatchObject({
				cx: 75,
				cy: 65,
				width: 150,
				height: 130,
			});
			// The frozen input state must be left untouched
			expect(rectOf(state)).toMatchObject({
				cx: 50,
				cy: 50,
				width: 100,
				height: 100,
			});
		});

		it("commits a resize once", () => {
			const handler = new TransformControlHandler();
			const state = { ...makeDragState(), commitVersion: 3 };

			const next = handler.handle(
				state,
				makeDragEndEvent({ x: 150, y: 130 }),
				registries,
			);

			expect(next.commitVersion).toBe(4);
		});

		it("commits nothing when the rotation knob is released at the angle it started from", () => {
			const handler = new TransformControlHandler();
			const started = handler.handle(
				{ ...makeDragState(), commitVersion: 3 },
				makeDragStartEvent("rotation"),
				registries,
			);
			// The knob's reference direction from the center (50, 50) is (+width, -height)
			const turned = handler.handle(
				started,
				{ ...makeDragEvent(150, 150), targetAction: "rotation" },
				registries,
			);

			const next = handler.handle(
				turned,
				makeDragEndEvent({ x: 150, y: -50 }, "rotation"),
				registries,
			);

			expect(next.objects).toBe(started.drag?.startSnapshot.objects);
			expect(next.commitVersion).toBe(3);
		});

		it("commits nothing when a lone polygon's rotation is released at the angle it started from", () => {
			const handler = new TransformControlHandler();
			// Bounding box 100x100 centered at (50, 50), like makeDragState's rect
			const polygon = {
				id: "rect-1",
				type: "polygon",
				features: PolygonFeatures,
				points: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 50, y: 100 },
				],
			} as unknown as ObjectState;
			const base = makeDragState();
			const objects = { "rect-1": polygon };
			const state = {
				...base,
				objects,
				drag: base.drag && {
					...base.drag,
					startSnapshot: { ...base.drag.startSnapshot, objects },
				},
				commitVersion: 3,
			};
			const started = handler.handle(
				state,
				makeDragStartEvent("rotation"),
				registries,
			);
			const turned = handler.handle(
				started,
				{ ...makeDragEvent(150, 150), targetAction: "rotation" },
				registries,
			);

			const back = handler.handle(
				turned,
				makeDragEndEvent({ x: 150, y: -50 }, "rotation"),
				registries,
			);
			const awayStarted = handler.handle(
				state,
				makeDragStartEvent("rotation"),
				registries,
			);
			const away = handler.handle(
				awayStarted,
				makeDragEndEvent({ x: 150, y: 150 }, "rotation"),
				registries,
			);

			expect(back.objects).toBe(objects);
			expect(back.commitVersion).toBe(3);
			expect(away.commitVersion).toBe(4);
		});

		it("judges a lone polygon's rotation against the frame angle it started from, not against none", () => {
			const handler = new TransformControlHandler();
			// Its frame turned by 90 keeps the center (50, 50) and the 100x100 size,
			// so the cursor at (150, 150) reads 90 and (150, -50) reads 0.
			const polygon = {
				id: "rect-1",
				type: "polygon",
				features: PolygonFeatures,
				points: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 50, y: 100 },
				],
			} as unknown as ObjectState;
			const base = makeDragState();
			const objects = { "rect-1": polygon };
			const state = {
				...base,
				objects,
				selectionPolyRotation: { objectId: "rect-1", rotation: 90 },
				drag: base.drag && {
					...base.drag,
					startSnapshot: { ...base.drag.startSnapshot, objects },
				},
				commitVersion: 3,
			};

			const stayed = handler.handle(
				handler.handle(state, makeDragStartEvent("rotation"), registries),
				makeDragEndEvent({ x: 150, y: 150 }, "rotation"),
				registries,
			);
			const turned = handler.handle(
				handler.handle(state, makeDragStartEvent("rotation"), registries),
				makeDragEndEvent({ x: 150, y: -50 }, "rotation"),
				registries,
			);

			expect(stayed.objects).toBe(objects);
			expect(stayed.commitVersion).toBe(3);
			expect(turned.commitVersion).toBe(4);
		});

		it("commits a rotation released away from the angle it started from", () => {
			const handler = new TransformControlHandler();
			const started = handler.handle(
				{ ...makeDragState(), commitVersion: 3 },
				makeDragStartEvent("rotation"),
				registries,
			);

			const next = handler.handle(
				started,
				makeDragEndEvent({ x: 150, y: 150 }, "rotation"),
				registries,
			);

			expect(next.commitVersion).toBe(4);
		});

		it("commits nothing when a resize is released within the stored precision of the size it started at", () => {
			const handler = new TransformControlHandler();
			const started = handler.handle(
				{ ...makeDragState(), commitVersion: 3 },
				makeDragStartEvent("resize:bottomRight"),
				registries,
			);

			const next = handler.handle(
				started,
				makeDragEndEvent({ x: 100.00001, y: 99.99999 }),
				registries,
			);

			expect(next.objects).toBe(started.drag?.startSnapshot.objects);
			expect(next.commitVersion).toBe(3);
		});

		it("puts a multi-selection back to its snapshot and commits nothing when a resize is released at its start size", () => {
			const handler = new TransformControlHandler();
			const objects: Record<string, ObjectState> = {
				a: makeRect("a", 25, 50, 50, 100),
				b: makeRect("b", 75, 50, 50, 100),
			};
			const multiSelectGroup = makeGroup("multi", ["a", "b"], {
				cx: 50,
				cy: 50,
				width: 100,
				height: 100,
			});
			const base = makeDragState();
			const state = {
				...base,
				objects,
				rootIds: ["a", "b"],
				selection: selectionOf(["a", "b"]),
				multiSelectGroup,
				drag: base.drag && {
					...base.drag,
					startSnapshot: {
						...base.drag.startSnapshot,
						objects,
						selection: selectionOf(["a", "b"]),
						selectedIdsWithDescendants: new Set(["a", "b"]),
						multiSelectGroup,
					},
				},
				commitVersion: 3,
			} as unknown as CanvasControllerState;
			const started = handler.handle(
				state,
				makeDragStartEvent("resize:bottomRight"),
				registries,
			);
			const stretched = handler.handle(
				started,
				makeDragEvent(150, 130),
				registries,
			);

			const next = handler.handle(
				stretched,
				makeDragEndEvent({ x: 100, y: 100 }),
				registries,
			);

			expect(next.objects).toBe(objects);
			expect(next.multiSelectGroup).toBe(multiSelectGroup);
			expect(next.commitVersion).toBe(3);
		});

		it("puts a multi-selection back to its snapshot and commits nothing when the rotation knob is released at the angle it started from", () => {
			const handler = new TransformControlHandler();
			const objects: Record<string, ObjectState> = {
				a: makeRect("a", 25, 50, 50, 100),
				b: makeRect("b", 75, 50, 50, 100),
			};
			const multiSelectGroup = makeGroup("multi", ["a", "b"], {
				cx: 50,
				cy: 50,
				width: 100,
				height: 100,
			});
			const base = makeDragState();
			const state = {
				...base,
				objects,
				rootIds: ["a", "b"],
				selection: selectionOf(["a", "b"]),
				multiSelectGroup,
				drag: base.drag && {
					...base.drag,
					startSnapshot: {
						...base.drag.startSnapshot,
						objects,
						selection: selectionOf(["a", "b"]),
						selectedIdsWithDescendants: new Set(["a", "b"]),
						multiSelectGroup,
					},
				},
				commitVersion: 3,
			} as unknown as CanvasControllerState;
			const started = handler.handle(
				state,
				makeDragStartEvent("rotation"),
				registries,
			);
			const turned = handler.handle(
				started,
				{ ...makeDragEvent(150, 150), targetAction: "rotation" },
				registries,
			);

			// The knob's reference direction from the group center (50, 50) is (+width, -height)
			const next = handler.handle(
				turned,
				makeDragEndEvent({ x: 150, y: -50 }, "rotation"),
				registries,
			);

			expect(next.objects).toBe(objects);
			expect(next.multiSelectGroup).toBe(multiSelectGroup);
			expect(next.commitVersion).toBe(3);
		});

		it("commits a multi-selection resize released away from its start size", () => {
			const handler = new TransformControlHandler();
			const objects: Record<string, ObjectState> = {
				a: makeRect("a", 25, 50, 50, 100),
				b: makeRect("b", 75, 50, 50, 100),
			};
			const multiSelectGroup = makeGroup("multi", ["a", "b"], {
				cx: 50,
				cy: 50,
				width: 100,
				height: 100,
			});
			const base = makeDragState();
			const state = {
				...base,
				objects,
				rootIds: ["a", "b"],
				selection: selectionOf(["a", "b"]),
				multiSelectGroup,
				drag: base.drag && {
					...base.drag,
					startSnapshot: {
						...base.drag.startSnapshot,
						objects,
						selection: selectionOf(["a", "b"]),
						selectedIdsWithDescendants: new Set(["a", "b"]),
						multiSelectGroup,
					},
				},
				commitVersion: 3,
			} as unknown as CanvasControllerState;
			const started = handler.handle(
				state,
				makeDragStartEvent("resize:bottomRight"),
				registries,
			);

			const next = handler.handle(
				started,
				makeDragEndEvent({ x: 150, y: 100 }),
				registries,
			);

			expect(next.commitVersion).toBe(4);
		});

		it("commits a resize released back at its start size when its dragStart dropped autoHeight", () => {
			const handler = new TransformControlHandler();
			const base = makeDragState();
			const rect = {
				...base.objects["rect-1"],
				autoHeight: true,
			} as ObjectState;
			const objects = { "rect-1": rect };
			const state = {
				...base,
				objects,
				drag: base.drag && {
					...base.drag,
					startSnapshot: { ...base.drag.startSnapshot, objects },
				},
				commitVersion: 3,
			};
			const started = handler.handle(
				state,
				makeDragStartEvent("resize:bottomRight"),
				registries,
			);

			const next = handler.handle(
				started,
				makeDragEndEvent({ x: 100, y: 100 }),
				registries,
			);

			expect(next.objects["rect-1"]).not.toHaveProperty("autoHeight");
			expect(next.commitVersion).toBe(4);
		});

		it("commits nothing when there is no drag to apply", () => {
			const handler = new TransformControlHandler();
			const state = { ...makeDragState(), drag: null, commitVersion: 3 };

			const next = handler.handle(
				state,
				makeDragEndEvent({ x: 150, y: 130 }),
				registries,
			);

			expect(next.objects).toBe(state.objects);
			expect(next.commitVersion).toBe(3);
		});
	});

	describe("a selection holding a type without turnAndFlip", () => {
		const UNTURNED_FEATURES = { type: "grid", geometry: "point" };
		/** A frame of a type declaring no transform: it carries no turn fields. */
		const unturned = (
			id: string,
			cx: number,
			cy: number,
			size: number,
		): ObjectState => {
			const {
				rotation: _rotation,
				scaleX: _scaleX,
				scaleY: _scaleY,
				...frame
			} = makeRect(id, cx, cy, size, size) as unknown as Record<
				string,
				unknown
			>;
			return {
				...frame,
				type: "grid",
				features: UNTURNED_FEATURES,
				minWidth: 40,
				minHeight: 30,
			} as unknown as ObjectState;
		};

		/** A drag carrying the bottom-right corner well past the top-left one. */
		const PAST_TOP_LEFT = makeDragEvent(-200, -200);

		const scaleOf = (object: ObjectState | GroupState | null | undefined) =>
			object as unknown as { scaleX: number; scaleY: number };

		it("stops a single one at its floor, unflipped", () => {
			const grid = unturned("rect-1", 50, 50, 100);
			const state = {
				...makeDragState(),
				objects: { "rect-1": grid },
			} as CanvasControllerState;
			state.drag = {
				...state.drag,
				startSnapshot: {
					...state.drag?.startSnapshot,
					objects: { "rect-1": grid },
					allowedSelectionTransforms: readAllowedSelectionTransforms(
						{ "rect-1": grid },
						["rect-1"],
					),
				},
			} as CanvasControllerState["drag"];

			const next = new TransformControlHandler().handle(
				state,
				PAST_TOP_LEFT,
				registries,
			);

			expect(next.objects["rect-1"]).not.toHaveProperty("scaleX");
			expect(next.objects["rect-1"]).not.toHaveProperty("scaleY");
			expect(next.objects["rect-1"]).not.toHaveProperty("rotation");
			expect(rectOf(next)).toMatchObject({ width: 40, height: 30 });
		});

		it("stops a multi-selection holding one, flipping none of its members", () => {
			const objects: Record<string, ObjectState> = {
				"rect-1": makeRect("rect-1", 25, 50, 50, 100),
				"grid-1": unturned("grid-1", 75, 50, 50),
			};
			const multiSelectGroup = makeGroup("multi", ["rect-1", "grid-1"], {
				cx: 50,
				cy: 50,
				width: 100,
				height: 100,
			});
			const viewport = { minX: 0, minY: 0, width: 1000, height: 800, zoom: 1 };
			const state = {
				registries,
				objects,
				rootIds: ["rect-1", "grid-1"],
				selection: selectionOf(["rect-1", "grid-1"]),
				viewport,
				multiSelectGroup,
				drag: {
					kind: "inert",
					snapFeedback: null,
					axisLockFeedback: null,
					edgeScrollEnabled: false,
					startSnapshot: {
						objects,
						keyPoints: {},
						bboxes: {},
						bboxEntries: [],
						snapCandidates: null,
						selection: selectionOf(["rect-1", "grid-1"]),
						selectedIdsWithDescendants: new Set(["rect-1", "grid-1"]),
						allowedSelectionTransforms: readAllowedSelectionTransforms(
							objects,
							["rect-1", "grid-1"],
						),
						multiSelectGroup,
						viewport,
					},
				},
			} as unknown as CanvasControllerState;

			const next = new TransformControlHandler().handle(
				state,
				PAST_TOP_LEFT,
				registries,
			);

			expect(scaleOf(next.multiSelectGroup)).toMatchObject({
				scaleX: 1,
				scaleY: 1,
			});
			expect(scaleOf(next.objects["rect-1"])).toMatchObject({
				scaleX: 1,
				scaleY: 1,
			});
			expect(next.objects["grid-1"]).not.toHaveProperty("scaleX");
			expect(next.objects["grid-1"]).not.toHaveProperty("scaleY");
		});
	});

	describe("a resize of a type without turnAndFlip released at its start size", () => {
		/** A frame of a type declaring no turnAndFlip: it carries no turn fields. */
		const resizedOnly = (
			id: string,
			cx: number,
			cy: number,
			width: number,
			height: number,
		): ObjectState => {
			const {
				rotation: _rotation,
				scaleX: _scaleX,
				scaleY: _scaleY,
				...frame
			} = makeRect(id, cx, cy, width, height) as unknown as Record<
				string,
				unknown
			>;
			return {
				...frame,
				type: "grid",
				features: {
					type: "grid",
					geometry: "rect",
					transform: {},
				},
			} as unknown as ObjectState;
		};

		it("commits nothing for one alone", () => {
			const handler = new TransformControlHandler();
			const grid = resizedOnly("rect-1", 50, 50, 100, 100);
			const base = makeDragState();
			const state = {
				...base,
				objects: { "rect-1": grid },
				drag: base.drag && {
					...base.drag,
					startSnapshot: {
						...base.drag.startSnapshot,
						objects: { "rect-1": grid },
						allowedSelectionTransforms: readAllowedSelectionTransforms(
							{ "rect-1": grid },
							["rect-1"],
						),
					},
				},
				commitVersion: 3,
			} as unknown as CanvasControllerState;
			const started = handler.handle(
				state,
				makeDragStartEvent("resize:bottomRight"),
				registries,
			);
			const stretched = handler.handle(
				started,
				makeDragEvent(150, 130),
				registries,
			);

			const next = handler.handle(
				stretched,
				makeDragEndEvent({ x: 100, y: 100 }),
				registries,
			);

			expect(next.objects).toBe(started.drag?.startSnapshot.objects);
			expect(next.commitVersion).toBe(3);
		});

		it("commits nothing for a multi-selection holding one", () => {
			const handler = new TransformControlHandler();
			const objects: Record<string, ObjectState> = {
				a: makeRect("a", 25, 50, 50, 100),
				b: resizedOnly("b", 75, 50, 50, 100),
			};
			const multiSelectGroup = makeGroup("multi", ["a", "b"], {
				cx: 50,
				cy: 50,
				width: 100,
				height: 100,
			});
			const base = makeDragState();
			const state = {
				...base,
				objects,
				rootIds: ["a", "b"],
				selection: selectionOf(["a", "b"]),
				multiSelectGroup,
				drag: base.drag && {
					...base.drag,
					startSnapshot: {
						...base.drag.startSnapshot,
						objects,
						selection: selectionOf(["a", "b"]),
						selectedIdsWithDescendants: new Set(["a", "b"]),
						allowedSelectionTransforms: readAllowedSelectionTransforms(
							objects,
							["a", "b"],
						),
						multiSelectGroup,
					},
				},
				commitVersion: 3,
			} as unknown as CanvasControllerState;
			const started = handler.handle(
				state,
				makeDragStartEvent("resize:bottomRight"),
				registries,
			);
			const stretched = handler.handle(
				started,
				makeDragEvent(150, 130),
				registries,
			);

			const next = handler.handle(
				stretched,
				makeDragEndEvent({ x: 100, y: 100 }),
				registries,
			);

			expect(next.objects).toBe(objects);
			expect(next.commitVersion).toBe(3);
		});
	});

	it("reads whether it may flip from the drag's start, not from the objects each move", () => {
		// Free objects under a snapshot saying no: a handler deciding per move
		// from the objects would flip.
		const state = makeDragState();
		const stopped = {
			...state,
			drag: {
				...state.drag,
				startSnapshot: {
					...state.drag?.startSnapshot,
					allowedSelectionTransforms: { turnAndFlip: false },
				},
			},
		} as CanvasControllerState;

		const next = new TransformControlHandler().handle(
			stopped,
			makeDragEvent(-200, -200),
			registries,
		);

		expect(
			next.objects["rect-1"] as unknown as { scaleX: number },
		).toMatchObject({ scaleX: 1 });
		expect(
			new TransformControlHandler().handle(
				state,
				makeDragEvent(-200, -200),
				registries,
			).objects["rect-1"] as unknown as { scaleX: number },
		).toMatchObject({ scaleX: -1 });
	});
});
