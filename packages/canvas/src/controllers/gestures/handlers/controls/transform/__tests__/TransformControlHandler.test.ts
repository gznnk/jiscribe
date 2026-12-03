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

const makeDragEndEvent = (last: { x: number; y: number }): CanvasEvent =>
	({
		type: "dragEnd",
		targetKind: "control",
		targetId: "transform",
		targetAction: "resize:bottomRight",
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
