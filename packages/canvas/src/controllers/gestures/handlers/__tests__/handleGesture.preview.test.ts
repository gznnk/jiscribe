import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import type { Gesture } from "../../recognizer/GestureRecognizerTypes";
import { handleGesture } from "../handleGesture";
import { commandAction } from "../menu/utils/menuActions";

const registries = createTestRegistries();

const doc = {
	version: 1,
	root: [{ id: "rect-1", type: "rect", x: 100, y: 100, width: 80, height: 40 }],
} as unknown as CanvasDoc;

/** In the toggle's preview, which the toolbar's pill can leave. */
const previewState = (): CanvasControllerState =>
	deepFreezeState({
		...createInitialControllerState(doc, registries),
		previewOwner: "toggle",
	});

type GestureOverrides = Partial<
	Pick<
		Gesture,
		| "type"
		| "button"
		| "pointerType"
		| "targetKind"
		| "targetId"
		| "targetPart"
		| "targetAction"
		| "clientDelta"
		| "scrollDelta"
		| "mods"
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

const apply = (
	state: CanvasControllerState,
	...gestures: Gesture[]
): CanvasControllerState =>
	gestures.reduce(
		(current, gesture) => handleGesture(current, gesture, registries),
		state,
	);

describe("handleGesture - preview", () => {
	it("pans with a left drag that starts on a shape, and moves nothing", () => {
		const start = previewState();
		const dragging = apply(
			start,
			onRect({ type: "pressed" }),
			onRect({ type: "dragStart", clientDelta: { x: 5, y: 0 } }),
			onRect({ type: "drag", clientDelta: { x: 100, y: 50 } }),
		);

		expect(dragging.drag?.kind).toBe("pan");
		expect(dragging.viewport.minX).toBeCloseTo(
			start.viewport.minX - 100 / start.viewport.zoom,
		);
		expect(dragging.viewport.minY).toBeCloseTo(
			start.viewport.minY - 50 / start.viewport.zoom,
		);
		expect(dragging.objects).toBe(start.objects);
		expect(dragging.selection.objectIds).toEqual([]);

		const ended = apply(
			dragging,
			onRect({ type: "dragEnd", clientDelta: { x: 100, y: 50 } }),
		);
		expect(ended.drag).toBeNull();
		expect(ended.commitVersion).toBe(start.commitVersion);
	});

	it("pans with a drag on a shape's control or part too", () => {
		const start = previewState();
		const dragged = apply(
			start,
			onRect({
				type: "dragStart",
				targetKind: "control",
				targetPart: "textSlot:body",
				targetAction: "resize:se",
				clientDelta: { x: 0, y: 30 },
			}),
		);

		expect(dragged.drag?.kind).toBe("pan");
		expect(dragged.objects).toBe(start.objects);
	});

	it("leaves a cooperative one-finger touch drag to the host page", () => {
		const start = previewState();
		const dragged = handleGesture(
			start,
			onRect({
				type: "dragStart",
				pointerType: "touch",
				clientDelta: { x: 0, y: 30 },
			}),
			registries,
			"cooperative",
		);

		expect(dragged.viewport).toEqual(start.viewport);
	});

	it("selects nothing and opens no text edit on a click or a double click", () => {
		const next = apply(
			previewState(),
			onRect({ type: "pressed" }),
			onRect({ type: "click" }),
			onRect({ type: "pressed" }),
			onRect({ type: "doubleClick" }),
		);

		expect(next.selection.objectIds).toEqual([]);
		expect(next.mode.kind).toBe("normal");
	});

	it("opens no context menu on a right click or a long press", () => {
		const rightClicked = apply(
			previewState(),
			onRect({ type: "pressed", button: 2 }),
			onRect({ type: "click", button: 2 }),
		);
		const longPressed = apply(
			previewState(),
			onRect({ type: "longPress", pointerType: "touch" }),
		);

		expect(rightClicked.contextMenuPosition).toBeNull();
		expect(rightClicked.selection.objectIds).toEqual([]);
		expect(longPressed.contextMenuPosition).toBeNull();
	});

	it("zooms on a Ctrl+wheel over a shape", () => {
		const start = previewState();
		const zoomed = apply(
			start,
			onRect({
				type: "wheel",
				scrollDelta: { deltaX: 0, deltaY: -100 },
				mods: { shift: false, alt: false, ctrl: true, meta: false },
			}),
		);

		expect(zoomed.viewport.zoom).toBeGreaterThan(start.viewport.zoom);
	});

	it("routes a menu press to its own handler, so the pill's toggle leaves preview", () => {
		const next = apply(
			previewState(),
			onRect({
				type: "click",
				targetKind: "menu",
				targetId: "toolbar",
				targetAction: commandAction("togglePreview"),
			}),
		);

		expect(next.previewOwner).toBeNull();
	});
});
