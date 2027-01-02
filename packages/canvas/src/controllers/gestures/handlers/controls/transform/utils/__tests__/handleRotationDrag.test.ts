import { PolygonFeatures, PolylineFeatures } from "@jiscribe/doc";
import { calcRotatedPoint, degreesToRadians } from "@jiscribe/geometry";
import type { PolyVertex } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../../../../../CanvasTypes";
import { createTestRegistries } from "../../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../../selection/__tests__/support/selectionOf";
import { readCachedPolyFrame } from "../../../../../../utils/extent/readCachedPolyFrame";
import { readAllowedSelectionTransforms } from "../../../../../../utils/readAllowedSelectionTransforms";
import type { CanvasEvent } from "../../../../../registry/GestureHandlerTypes";
import { handleRotationDrag } from "../handleRotationDrag";

const registries = createTestRegistries();

const VIEWPORT = { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 };

const makeRect = (
	id: string,
	cx: number,
	cy: number,
	width = 100,
	height = 50,
): ObjectState =>
	({
		id,
		type: "rect",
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
	cx: number,
	cy: number,
	width = 100,
	height = 50,
): GroupState =>
	({
		id,
		type: "group",
		childIds,
		cx,
		cy,
		width,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as GroupState;

const makeState = (
	objects: Record<string, ObjectState>,
	selectedIds: string[],
	multiSelectGroup: GroupState | null = null,
	dragKind: "inert" | "transform" = "inert",
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		registries,
		objects,
		rootIds: Object.keys(objects),
		selection: selectionOf(selectedIds),
		multiSelectGroup,
		viewport: VIEWPORT,
		drag: {
			kind: dragKind,
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects,
				keyPoints: {},
				snapCandidates: { x: [], y: [] },
				selectedIds,
				selectedIdsWithDescendants: new Set(selectedIds),
				allowedSelectionTransforms: readAllowedSelectionTransforms(
					objects,
					selectedIds,
				),
				multiSelectGroup,
				viewport: VIEWPORT,
			},
		},
	}) as unknown as CanvasControllerState;

const makeDragEvent = (
	last: { x: number; y: number },
	{ shift = false }: { shift?: boolean } = {},
): CanvasEvent =>
	({
		type: "drag",
		targetKind: "control",
		targetId: "transform",
		targetAction: "rotation",
		button: 0,
		last,
		mods: { shift, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

/** Distance from the frame center to the cursor. Free, since only the angle counts */
const CURSOR_RADIUS = 150;

/**
 * Cursor position that turns the 100x50 frame centered at (50, 25) to an
 * absolute rotation of `degrees`: that many degrees off the rotation reference
 * vector (cx + width, cy - height).
 */
const cursorForRotation = (degrees: number): { x: number; y: number } => {
	const referenceRadian = Math.atan2(-50, 100);
	const targetRadian = referenceRadian + (degrees * Math.PI) / 180;
	return {
		x: 50 + CURSOR_RADIUS * Math.cos(targetRadian),
		y: 25 + CURSOR_RADIUS * Math.sin(targetRadian),
	};
};

/**
 * The rotation reference point of a 100x50 frame centered at (50, 25) is
 * toward (cx + width, cy - height) = (150, -25). Placing the cursor on that
 * reference vector rotated by θ yields rotation = θ.
 */
describe("handleRotationDrag", () => {
	describe("single selection (rect)", () => {
		it("cursor on the reference vector rotated by 90 degrees sets rotation to 90", () => {
			// Reference vector (100, -50) rotated +90 -> (50, 100), so cursor = (100, 125)
			const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
				"rect-1",
			]);
			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 100, y: 125 }),
				registries,
			);
			expect(next.objects["rect-1"]).toMatchObject({ rotation: 90 });
		});

		it("rounds the rotation to an integer", () => {
			// Cursor at (150, 25): angle 0, reference angle atan2(-50, 100) = -26.565...deg -> rounds to 27
			const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
				"rect-1",
			]);
			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 150, y: 25 }),
				registries,
			);
			expect(next.objects["rect-1"]).toMatchObject({ rotation: 27 });
		});

		it("normalizes negative angles into the 0-360 range", () => {
			// Reference vector (100, -50) rotated -90 -> (-50, -100), so cursor = (0, -75) -> 270
			const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
				"rect-1",
			]);
			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 0, y: -75 }),
				registries,
			);
			expect(next.objects["rect-1"]).toMatchObject({ rotation: 270 });
		});

		it("keeps the center and size unchanged", () => {
			const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
				"rect-1",
			]);
			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 100, y: 125 }),
				registries,
			);
			expect(next.objects["rect-1"]).toMatchObject({
				cx: 50,
				cy: 25,
				width: 100,
				height: 50,
			});
		});
	});

	describe("single selection (group)", () => {
		it("rotates the group and its children about the group center", () => {
			const child = makeRect("rect-a", 30, 25, 10, 10);
			const group = makeGroup("grp", ["rect-a"], 50, 25);
			const state = makeState({ grp: group, "rect-a": child }, ["grp"]);

			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 100, y: 125 }),
				registries,
			);

			expect(next.objects["grp"]).toMatchObject({ rotation: 90 });
			// Child center (30, 25) rotated +90 about (50, 25) -> (50, 5)
			const rotatedChild = next.objects["rect-a"] as unknown as {
				cx: number;
				cy: number;
				rotation: number;
			};
			expect(rotatedChild.rotation).toBe(90);
			expect(rotatedChild.cx).toBeCloseTo(50);
			expect(rotatedChild.cy).toBeCloseTo(5);
		});
	});

	describe("single selection (polygon / polyline)", () => {
		const makePoly = (
			type: "polygon" | "polyline",
			points: PolyVertex[],
		): ObjectState =>
			({
				id: "poly",
				type,
				features: type === "polygon" ? PolygonFeatures : PolylineFeatures,
				points,
			}) as unknown as ObjectState;

		// Bounding box 100x50 centered at (50, 25), so cursorForRotation applies
		const TRIANGLE = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 50, y: 50 },
		];

		const pointsOf = (state: CanvasControllerState) =>
			(
				state.objects["poly"] as unknown as {
					points: PolyVertex[];
				}
			).points;

		const rotationOf = (state: CanvasControllerState) =>
			state.selectionPolyRotation?.rotation;

		/** The triangle turned by `degrees` about its box's center (50, 25) */
		const turnedTriangle = (degrees: number) =>
			TRIANGLE.map((point) =>
				calcRotatedPoint(point.x, point.y, 50, 25, degreesToRadians(degrees)),
			);

		/**
		 * The state with its frame already turned by `rotation`, both live and as
		 * dragStart took it
		 */
		const withPolyRotation = (
			state: CanvasControllerState,
			rotation: number,
			objectId = "poly",
		): CanvasControllerState => {
			const selectionPolyRotation = { objectId, rotation };
			const drag = state.drag;
			return {
				...state,
				selectionPolyRotation,
				drag: drag && {
					...drag,
					startSnapshot: { ...drag.startSnapshot, selectionPolyRotation },
				},
			};
		};

		const expectPointsCloseTo = (
			actualPoints: readonly PolyVertex[],
			expectedPoints: readonly { x: number; y: number }[],
		) => {
			expect(actualPoints).toHaveLength(expectedPoints.length);
			expectedPoints.forEach((expectedPoint, index) => {
				expect(actualPoints[index].x).toBeCloseTo(expectedPoint.x, 9);
				expect(actualPoints[index].y).toBeCloseTo(expectedPoint.y, 9);
			});
		};

		it("turns the vertices about the start bounding box's center and stores no angle on the shape", () => {
			const state = makeState(
				{ poly: makePoly("polygon", TRIANGLE) },
				["poly"],
				null,
				"transform",
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);

			// +90deg about (50, 25): (0,0) -> (75,-25), (100,0) -> (75,75), (50,50) -> (25,25)
			const points = pointsOf(next);
			expect(points[0].x).toBeCloseTo(75);
			expect(points[0].y).toBeCloseTo(-25);
			expect(points[1].x).toBeCloseTo(75);
			expect(points[1].y).toBeCloseTo(75);
			expect(points[2].x).toBeCloseTo(25);
			expect(points[2].y).toBeCloseTo(25);
			expect(next.objects["poly"]).not.toHaveProperty("rotation");
		});

		it("writes the angle to selectionPolyRotation, framing the start box turned by it", () => {
			const state = makeState(
				{ poly: makePoly("polygon", TRIANGLE) },
				["poly"],
				null,
				"transform",
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(37)),
				registries,
			);

			expect(next.selectionPolyRotation).toEqual({
				objectId: "poly",
				rotation: 37,
			});
			const frame = readCachedPolyFrame({ points: pointsOf(next) }, 37);
			expect(frame?.cx).toBeCloseTo(50, 9);
			expect(frame?.cy).toBeCloseTo(25, 9);
			expect(frame?.width).toBeCloseTo(100, 9);
			expect(frame?.height).toBeCloseTo(50, 9);
		});

		it("turns the vertices from a turned frame by the change, writing the absolute angle", () => {
			const state = withPolyRotation(
				makeState(
					{ poly: makePoly("polygon", turnedTriangle(30)) },
					["poly"],
					null,
					"transform",
				),
				30,
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);

			expect(rotationOf(next)).toBe(90);
			expectPointsCloseTo(pointsOf(next), turnedTriangle(90));
		});

		it("drops the angle to null when the frame is turned back to 0", () => {
			const state = withPolyRotation(
				makeState(
					{ poly: makePoly("polygon", turnedTriangle(30)) },
					["poly"],
					null,
					"transform",
				),
				30,
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(0)),
				registries,
			);

			expect(next.selectionPolyRotation).toBeNull();
			expectPointsCloseTo(pointsOf(next), TRIANGLE);
		});

		it("reads the start angle from the snapshot, so a second frame adds no turn", () => {
			const state = withPolyRotation(
				makeState(
					{ poly: makePoly("polygon", turnedTriangle(30)) },
					["poly"],
					null,
					"transform",
				),
				30,
			);
			const first = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);
			const second = handleRotationDrag(
				first,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);

			expect(rotationOf(second)).toBe(90);
			expectPointsCloseTo(pointsOf(second), turnedTriangle(90));
		});

		it("ignores a start angle naming another object", () => {
			const state = withPolyRotation(
				makeState(
					{ poly: makePoly("polygon", TRIANGLE) },
					["poly"],
					null,
					"transform",
				),
				30,
				"other",
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);

			expect(rotationOf(next)).toBe(90);
			expectPointsCloseTo(pointsOf(next), turnedTriangle(90));
		});

		it("turns a curved poly about its curve's box, turning its handles with it", () => {
			// Peaks at y = -10 (3/4 of 80 above y = 50): the box is about
			// x 0..100, y -10..50, its center about (50, 20).
			const state = makeState(
				{
					poly: makePoly("polyline", [
						{ x: 0, y: 50, handleOut: { x: 0, y: -80 } },
						{ x: 100, y: 50, handleIn: { x: 0, y: -80 } },
					]),
				},
				["poly"],
				null,
				"transform",
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 200, y: 200 }),
				registries,
			);

			const rotation = rotationOf(next) ?? 0;
			const frame = readCachedPolyFrame({ points: pointsOf(next) }, rotation);
			expect(frame?.cy).toBeCloseTo(20, 0);
			expect(frame?.height).toBeCloseTo(60, 0);
			const [start] = pointsOf(next);
			const turnedRadians = (rotation * Math.PI) / 180;
			expect(start.handleOut?.x).toBeCloseTo(80 * Math.sin(turnedRadians));
			expect(start.handleOut?.y).toBeCloseTo(-80 * Math.cos(turnedRadians));
		});

		it("snaps to 15-degree steps while Shift is held", () => {
			const state = makeState(
				{ poly: makePoly("polygon", TRIANGLE) },
				["poly"],
				null,
				"transform",
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(52), { shift: true }),
				registries,
			);

			expect(rotationOf(next)).toBe(45);
			// (100,0) turned 45deg about (50,25)
			const radians = Math.PI / 4;
			expect(pointsOf(next)[1].x).toBeCloseTo(
				50 + 50 * Math.cos(radians) + 25 * Math.sin(radians),
			);
			expect(pointsOf(next)[1].y).toBeCloseTo(
				25 + 50 * Math.sin(radians) - 25 * Math.cos(radians),
			);
		});

		it("computes every frame from the start snapshot, not from the previous frame", () => {
			const state = makeState(
				{ poly: makePoly("polygon", TRIANGLE) },
				["poly"],
				null,
				"transform",
			);
			const first = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);
			const second = handleRotationDrag(
				first,
				makeDragEvent(cursorForRotation(90)),
				registries,
			);

			expect(rotationOf(second)).toBe(90);
			expect(pointsOf(second)[0].x).toBeCloseTo(75);
			expect(pointsOf(second)[0].y).toBeCloseTo(-25);
		});

		it("turns a polyline the same way", () => {
			const state = makeState(
				{
					poly: makePoly("polyline", [
						{ x: 0, y: 0 },
						{ x: 100, y: 50 },
					]),
				},
				["poly"],
				null,
				"transform",
			);
			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(180)),
				registries,
			);

			expect(pointsOf(next)[0].x).toBeCloseTo(100);
			expect(pointsOf(next)[0].y).toBeCloseTo(50);
			expect(pointsOf(next)[1].x).toBeCloseTo(0);
			expect(pointsOf(next)[1].y).toBeCloseTo(0);
			expect(rotationOf(next)).toBe(180);
		});

		it("leaves a single connector alone", () => {
			const connector = {
				id: "line",
				type: "connector",
				points: [{ x: 50, y: 50 }],
				source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
				target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
			} as unknown as ObjectState;
			const state = makeState({ line: connector }, ["line"], null, "transform");

			expect(
				handleRotationDrag(
					state,
					makeDragEvent(cursorForRotation(90)),
					registries,
				),
			).toBe(state);
		});
	});

	describe("multi-selection", () => {
		it("rotates each selected object relative to the multiSelectGroup", () => {
			const rectA = makeRect("rect-a", 30, 25, 10, 10);
			const rectB = makeRect("rect-b", 70, 25, 10, 10);
			const multiSelectGroup = makeGroup(
				"multi-select-group",
				["rect-a", "rect-b"],
				50,
				25,
			);
			const state = makeState(
				{ "rect-a": rectA, "rect-b": rectB },
				["rect-a", "rect-b"],
				multiSelectGroup,
			);

			const next = handleRotationDrag(
				state,
				makeDragEvent({ x: 100, y: 125 }),
				registries,
			);

			expect(next.multiSelectGroup).toMatchObject({ rotation: 90 });
			// Centers rotate +90 about the group center (50, 25)
			const rotatedA = next.objects["rect-a"] as unknown as {
				cx: number;
				cy: number;
				rotation: number;
			};
			const rotatedB = next.objects["rect-b"] as unknown as {
				cx: number;
				cy: number;
				rotation: number;
			};
			expect(rotatedA.rotation).toBe(90);
			expect(rotatedA.cx).toBeCloseTo(50);
			expect(rotatedA.cy).toBeCloseTo(5);
			expect(rotatedB.rotation).toBe(90);
			expect(rotatedB.cx).toBeCloseTo(50);
			expect(rotatedB.cy).toBeCloseTo(45);
		});
	});

	describe("Shift snapping", () => {
		it.each([
			{ rawDegrees: 37, snapped: 30 },
			{ rawDegrees: 52, snapped: 45 },
			// 353 rounds up to 360, which normalizes back to 0
			{ rawDegrees: 353, snapped: 0 },
		])(
			"snaps $rawDegrees degrees to $snapped while Shift is held",
			({ rawDegrees, snapped }) => {
				const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
					"rect-1",
				]);
				const next = handleRotationDrag(
					state,
					makeDragEvent(cursorForRotation(rawDegrees), { shift: true }),
					registries,
				);
				expect(next.objects["rect-1"]).toMatchObject({ rotation: snapped });
			},
		);

		it.each([37, 52, 353])(
			"keeps %i degrees as is without Shift",
			(rawDegrees) => {
				const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
					"rect-1",
				]);
				const next = handleRotationDrag(
					state,
					makeDragEvent(cursorForRotation(rawDegrees)),
					registries,
				);
				expect(next.objects["rect-1"]).toMatchObject({ rotation: rawDegrees });
			},
		);

		it("snaps the multi-selection group the same way", () => {
			const rectA = makeRect("rect-a", 30, 25, 10, 10);
			const rectB = makeRect("rect-b", 70, 25, 10, 10);
			const multiSelectGroup = makeGroup(
				"multi-select-group",
				["rect-a", "rect-b"],
				50,
				25,
			);
			const state = makeState(
				{ "rect-a": rectA, "rect-b": rectB },
				["rect-a", "rect-b"],
				multiSelectGroup,
			);

			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(37), { shift: true }),
				registries,
			);

			expect(next.multiSelectGroup).toMatchObject({ rotation: 30 });
			expect(next.objects["rect-a"]).toMatchObject({ rotation: 30 });
		});

		it("snaps a selected group the same way", () => {
			const child = makeRect("rect-a", 30, 25, 10, 10);
			const group = makeGroup("grp", ["rect-a"], 50, 25);
			const state = makeState({ grp: group, "rect-a": child }, ["grp"]);

			const next = handleRotationDrag(
				state,
				makeDragEvent(cursorForRotation(52), { shift: true }),
				registries,
			);

			expect(next.objects["grp"]).toMatchObject({ rotation: 45 });
			expect(next.objects["rect-a"]).toMatchObject({ rotation: 45 });
		});
	});

	describe("guards", () => {
		it("returns the state as is when no drag is open", () => {
			const state = {
				objects: { "rect-1": makeRect("rect-1", 50, 25) },
				selection: selectionOf(["rect-1"]),
				drag: null,
			} as unknown as CanvasControllerState;
			expect(
				handleRotationDrag(
					state,
					makeDragEvent({ x: 100, y: 125 }),
					registries,
				),
			).toBe(state);
		});

		it("returns the state as is when the selected object is not a transformed frame", () => {
			const notFrame = { id: "text-1", type: "text" } as unknown as ObjectState;
			const state = makeState({ "text-1": notFrame }, ["text-1"]);
			expect(
				handleRotationDrag(
					state,
					makeDragEvent({ x: 100, y: 125 }),
					registries,
				),
			).toBe(state);
		});
	});

	describe("a selection holding a type without turnAndFlip", () => {
		/** A frame of a type declaring no transform: it carries no turn fields. */
		const unturned = (id: string, cx: number, cy: number): ObjectState => {
			const {
				rotation: _rotation,
				scaleX: _scaleX,
				scaleY: _scaleY,
				...frame
			} = makeRect(id, cx, cy) as unknown as Record<string, unknown>;
			return {
				...frame,
				type: "grid",
				features: { type: "grid", geometry: "point" },
			} as unknown as ObjectState;
		};

		it("leaves a single one as it was", () => {
			const state = makeState({ "grid-1": unturned("grid-1", 50, 25) }, [
				"grid-1",
			]);

			expect(
				handleRotationDrag(
					state,
					makeDragEvent({ x: 100, y: 125 }),
					registries,
				),
			).toBe(state);
		});

		it("leaves a group holding one as it was, turning none of its members", () => {
			const state = makeState(
				{
					grp: makeGroup("grp", ["grid-1", "rect-a"], 50, 25),
					"grid-1": unturned("grid-1", 30, 25),
					"rect-a": makeRect("rect-a", 70, 25, 10, 10),
				},
				["grp"],
			);

			expect(
				handleRotationDrag(
					state,
					makeDragEvent({ x: 100, y: 125 }),
					registries,
				),
			).toBe(state);
		});
	});

	it("reads whether it may turn from the drag's start, not from the objects each move", () => {
		// A free rect under a snapshot saying no: a handler deciding per move from
		// the objects would turn it.
		const state = makeState({ "rect-1": makeRect("rect-1", 50, 25) }, [
			"rect-1",
		]);
		const refused = {
			...state,
			drag: {
				...state.drag,
				startSnapshot: {
					...state.drag?.startSnapshot,
					allowedSelectionTransforms: { turnAndFlip: false },
				},
			},
		} as CanvasControllerState;

		expect(
			handleRotationDrag(
				refused,
				makeDragEvent({ x: 100, y: 125 }),
				registries,
			),
		).toBe(refused);
	});
});
