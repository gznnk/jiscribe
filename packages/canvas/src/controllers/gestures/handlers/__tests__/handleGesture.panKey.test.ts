import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	createTestPathDrawMode,
	createTestPathPreview,
} from "../../../__tests__/support/createTestPathDraw";
import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import type { Stencil } from "../../../ui/objects/Stencil";
import type { Gesture } from "../../recognizer/GestureRecognizerTypes";
import { handleGesture } from "../handleGesture";

const registries = createTestRegistries();

const doc = {
	version: 1,
	root: [
		{ id: "rect-1", type: "rect", x: 100, y: 100, width: 80, height: 40 },
		{ id: "rect-2", type: "rect", x: 300, y: 100, width: 80, height: 40 },
	],
} as unknown as CanvasDoc;

/** Space held while editing, with rect-2 selected so a lost selection shows. */
const heldState = (
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState =>
	deepFreezeState({
		...createInitialControllerState(doc, registries),
		selection: selectionOf(["rect-2"]),
		isPanKeyHeld: true,
		...overrides,
	});

type GestureOverrides = Partial<
	Pick<
		Gesture,
		| "type"
		| "button"
		| "pointerType"
		| "targetKind"
		| "targetId"
		| "targetAction"
		| "clientDelta"
	>
>;

/** A mouse gesture on rect-1's body, at (140, 120). */
const onRect = (overrides: GestureOverrides): Gesture => {
	const clientDelta = overrides.clientDelta ?? { x: 0, y: 0 };
	return {
		type: "click",
		button: 0,
		pointerType: "mouse",
		targetKind: "object",
		targetId: "rect-1",
		start: { x: 140, y: 120 },
		last: { x: 140 + clientDelta.x, y: 120 + clientDelta.y },
		delta: clientDelta,
		clientStart: { x: 140, y: 120 },
		clientLast: { x: 140 + clientDelta.x, y: 120 + clientDelta.y },
		clientDelta,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
		getHovered: () => [],
		time: 0,
		target: null,
		...overrides,
	} as Gesture;
};

/** The same gesture on the background, at the same point. */
const onCanvas = (overrides: GestureOverrides): Gesture =>
	onRect({ targetKind: "canvas", targetId: "canvas", ...overrides });

const apply = (
	state: CanvasControllerState,
	...gestures: Gesture[]
): CanvasControllerState =>
	gestures.reduce(
		(current, gesture) => handleGesture(current, gesture, registries),
		state,
	);

const expectPannedBy = (
	start: CanvasControllerState,
	next: CanvasControllerState,
	clientDelta: { x: number; y: number },
) => {
	expect(next.viewport.minX).toBeCloseTo(
		start.viewport.minX - clientDelta.x / start.viewport.zoom,
	);
	expect(next.viewport.minY).toBeCloseTo(
		start.viewport.minY - clientDelta.y / start.viewport.zoom,
	);
};

describe("handleGesture - Space pan", () => {
	it("pans with a left drag that starts on a shape, and moves or selects nothing", () => {
		const start = heldState();
		const dragging = apply(
			start,
			onRect({ type: "pressed" }),
			onRect({ type: "dragStart", clientDelta: { x: 5, y: 0 } }),
			onRect({ type: "drag", clientDelta: { x: 100, y: 50 } }),
		);

		expect(dragging.drag?.kind).toBe("pan");
		expectPannedBy(start, dragging, { x: 100, y: 50 });
		expect(dragging.objects).toBe(start.objects);
		expect(dragging.selection).toBe(start.selection);

		const ended = apply(
			dragging,
			onRect({ type: "dragEnd", clientDelta: { x: 100, y: 50 } }),
		);
		expect(ended.drag).toBeNull();
		expect(ended.selection).toBe(start.selection);
		expect(ended.commitVersion).toBe(start.commitVersion);
	});

	it("pans with a drag on a control too", () => {
		const start = heldState();
		const dragged = apply(
			start,
			onRect({
				type: "dragStart",
				targetKind: "control",
				targetAction: "resize:se",
				clientDelta: { x: 0, y: 30 },
			}),
		);

		expect(dragged.drag?.kind).toBe("pan");
		expect(dragged.objects).toBe(start.objects);
	});

	it("keeps panning to the end of the drag once Space is let go", () => {
		const start = heldState();
		const started = apply(
			start,
			onRect({ type: "dragStart", clientDelta: { x: 5, y: 0 } }),
		);
		const released = { ...started, isPanKeyHeld: false };

		const dragged = apply(
			released,
			onRect({ type: "drag", clientDelta: { x: 80, y: 0 } }),
		);
		expect(dragged.drag?.kind).toBe("pan");
		expectPannedBy(start, dragged, { x: 80, y: 0 });
		expect(dragged.objects).toBe(start.objects);

		const ended = apply(
			dragged,
			onRect({ type: "dragEnd", clientDelta: { x: 80, y: 0 } }),
		);
		expect(ended.drag).toBeNull();
		expect(ended.selection).toBe(start.selection);
	});

	it("changes no selection on a click or a double click, on a shape or the background", () => {
		const start = heldState();
		const next = apply(
			start,
			onRect({ type: "pressed" }),
			onRect({ type: "click" }),
			onRect({ type: "pressed" }),
			onRect({ type: "doubleClick" }),
			onCanvas({ type: "pressed" }),
			onCanvas({ type: "click" }),
		);

		expect(next.selection).toBe(start.selection);
		expect(next.mode.kind).toBe("normal");
	});

	it("starts no marquee from the background", () => {
		const start = heldState();
		const dragged = apply(
			start,
			onCanvas({ type: "pressed" }),
			onCanvas({ type: "dragStart", clientDelta: { x: 5, y: 5 } }),
		);

		expect(dragged.drag?.kind).toBe("pan");
		expect(dragged.selection).toBe(start.selection);
	});

	it("pans with a drawing tool armed instead of drawing", () => {
		const start = heldState({
			mode: {
				kind: "draw",
				preset: { id: "rect", objectType: "rect" } as Stencil,
			},
		});
		const dragged = apply(
			start,
			onCanvas({ type: "dragStart", clientDelta: { x: 5, y: 0 } }),
			onCanvas({ type: "drag", clientDelta: { x: 40, y: 0 } }),
			onCanvas({ type: "dragEnd", clientDelta: { x: 40, y: 0 } }),
		);

		expect(dragged.objects).toBe(start.objects);
		expect(dragged.mode).toBe(start.mode);
		expectPannedBy(start, dragged, { x: 40, y: 0 });
	});

	it("pans mid-path, keeping the vertices and dropping the rubber band", () => {
		const start = heldState({
			selection: selectionOf([]),
			mode: createTestPathDrawMode(),
			pathPreview: createTestPathPreview(),
		});
		const dragged = apply(
			start,
			onCanvas({ type: "dragStart", clientDelta: { x: 5, y: 0 } }),
			onCanvas({ type: "drag", clientDelta: { x: 40, y: 0 } }),
		);

		expect(dragged.drag?.kind).toBe("pan");
		expect(dragged.mode).toBe(start.mode);
		expect(dragged.pathPreview).toBeNull();
		expectPannedBy(start, dragged, { x: 40, y: 0 });

		const clicked = apply(
			apply(dragged, onCanvas({ type: "dragEnd" })),
			onCanvas({ type: "pressed" }),
			onCanvas({ type: "click" }),
		);
		expect(clicked.mode).toBe(start.mode);
	});

	it("leaves a menu press to the menu", () => {
		const start = heldState();
		const next = apply(
			start,
			onRect({
				type: "dragStart",
				targetKind: "menu",
				targetId: "toolbar",
				clientDelta: { x: 5, y: 0 },
			}),
		);

		expect(next.drag?.kind).not.toBe("pan");
		expect(next.viewport).toEqual(start.viewport);
	});

	it("leaves the middle button's pan and the right button's context menu as they are", () => {
		const start = heldState();
		const middleDragged = apply(
			start,
			onRect({ type: "dragStart", button: 1, clientDelta: { x: 5, y: 0 } }),
			onRect({ type: "drag", button: 1, clientDelta: { x: 60, y: 0 } }),
		);
		const rightClicked = apply(
			start,
			onRect({ type: "pressed", button: 2 }),
			onRect({ type: "click", button: 2 }),
		);

		expect(middleDragged.drag?.kind).toBe("pan");
		expectPannedBy(start, middleDragged, { x: 60, y: 0 });
		expect(rightClicked.contextMenuPosition).not.toBeNull();
		expect(rightClicked.selection.objectIds).toEqual(["rect-1"]);
	});

	it("leaves a touch drag on a shape to the shape", () => {
		const start = heldState();
		const dragged = apply(
			start,
			onRect({ type: "pressed", pointerType: "touch" }),
			onRect({
				type: "dragStart",
				pointerType: "touch",
				clientDelta: { x: 20, y: 0 },
			}),
		);

		expect(dragged.drag?.kind).toBe("move");
	});
});
