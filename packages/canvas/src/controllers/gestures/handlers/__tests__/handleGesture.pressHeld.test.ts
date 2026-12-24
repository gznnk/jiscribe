import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it, vi } from "vitest";

import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import type {
	Gesture,
	GestureType,
} from "../../recognizer/GestureRecognizerTypes";
import { handleGesture } from "../handleGesture";

/**
 * handleGesture keeps `isPressHeld`: raised by the recognizer's pressed, lowered
 * by every gesture that ends a press, left alone by the rest.
 */

const registries = createTestRegistries();

const emptyDoc: CanvasDoc = {
	version: 1,
	root: [],
} as unknown as CanvasDoc;

const baseState = (isPressHeld: boolean): CanvasControllerState =>
	deepFreezeState({
		...createInitialControllerState(emptyDoc, registries),
		isPressHeld,
	});

/** A primary-button mouse gesture of the given type on the canvas background. */
const onBackground = (
	type: GestureType,
	overrides: Partial<Pick<Gesture, "targetKind" | "targetId">> = {},
): Gesture =>
	({
		type,
		button: 0,
		pointerType: "mouse",
		targetKind: "canvas",
		targetId: "canvas",
		start: { x: 0, y: 0 },
		last: { x: 0, y: 0 },
		delta: { x: 0, y: 0 },
		clientStart: { x: 0, y: 0 },
		clientLast: { x: 0, y: 0 },
		clientDelta: { x: 0, y: 0 },
		mods: { shift: false, alt: false, ctrl: false, meta: false },
		getHovered: () => [],
		time: 0,
		target: null,
		scrollDelta: type === "wheel" ? { deltaX: 0, deltaY: 10 } : undefined,
		...overrides,
	}) as Gesture;

describe("handleGesture - isPressHeld", () => {
	it("raises it on pressed", () => {
		const next = handleGesture(
			baseState(false),
			onBackground("pressed"),
			registries,
		);

		expect(next.isPressHeld).toBe(true);
	});

	it.each<GestureType>(["click", "doubleClick", "dragEnd", "longPress"])(
		"lowers it on %s",
		(type) => {
			const next = handleGesture(
				baseState(true),
				onBackground(type),
				registries,
			);

			expect(next.isPressHeld).toBe(false);
		},
	);

	it("lowers it on pressCancel", () => {
		const next = handleGesture(
			baseState(true),
			onBackground("pressCancel"),
			registries,
		);

		expect(next.isPressHeld).toBe(false);
	});

	it.each<GestureType>(["dragStart", "drag", "hover", "wheel"])(
		"leaves it as it is on %s",
		(type) => {
			for (const isPressHeld of [true, false]) {
				const next = handleGesture(
					baseState(isPressHeld),
					onBackground(type),
					registries,
				);

				expect(next.isPressHeld).toBe(isPressHeld);
			}
		},
	);

	it("routes pressCancel to no handler, and returns the same state when the flag is already down", () => {
		const routingRegistries = createTestRegistries();
		const handleSpy = vi.spyOn(routingRegistries.gestureHandler, "handle");
		const state = baseState(false);

		const next = handleGesture(
			state,
			onBackground("pressCancel"),
			routingRegistries,
		);

		expect(handleSpy).not.toHaveBeenCalled();
		expect(next).toBe(state);
	});

	it("has the last word over a handler that writes the flag itself", () => {
		const probeRegistries = createTestRegistries();
		// Stands for a command run from a handler that resets the UI state (an
		// undo's restore) or sets it for its own reasons.
		probeRegistries.gestureHandler.register("probe", {
			supports: (event) => event.targetKind === "probe",
			handle: (state) => ({ ...state, isPressHeld: !state.isPressHeld }),
		});
		const probe = { targetKind: "probe", targetId: "probe" };

		const pressed = handleGesture(
			baseState(true),
			onBackground("pressed", probe),
			probeRegistries,
		);
		expect(pressed.isPressHeld).toBe(true);

		const clicked = handleGesture(
			baseState(false),
			onBackground("click", probe),
			probeRegistries,
		);
		expect(clicked.isPressHeld).toBe(false);
	});
});
