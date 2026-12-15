import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GestureRecognizer } from "../GestureRecognizer";
import { LONG_PRESS_DURATION_MS } from "../GestureRecognizerConstants";
import type { GestureRecognizerConfig } from "../GestureRecognizerTypes";
import type * as RecognizerTargeting from "../targeting";
import type * as RecognizerUtils from "../utils";

/**
 * Coverage for GestureRecognizer.isPressHeld: true only while a press the
 * recognizer took is under way and the container still captures its pointer.
 *
 * Same harness as GestureRecognizer.behaviors.test.ts, with a container fake
 * that tracks pointer capture over a set of pointer ids (jsdom has none).
 */

const mockUtil = vi.hoisted(() => ({
	nativePointer: false,
}));

vi.mock("../targeting", async (importActual) => {
	const actual = await importActual<typeof RecognizerTargeting>();
	return {
		...actual,
		getGestureTarget: () => ({ id: "obj-1", kind: "rect" }),
		createGetHovered: () => () => [],
		getInputValue: () => undefined,
		readInputValue: () => undefined,
		isGestureOptedOut: () => false,
		isNativePointerTarget: () => mockUtil.nativePointer,
	};
});

vi.mock("../utils", async (importActual) => {
	const actual = await importActual<typeof RecognizerUtils>();
	return {
		...actual,
		getWorldPoint: (
			_svg: unknown,
			_viewport: unknown,
			clientX: number,
			clientY: number,
		) => ({ x: clientX, y: clientY }),
		detectEdgeProximity: () => ({ isNearEdge: false }),
		calculateScrollDelta: () => ({ deltaX: 0, deltaY: 0 }),
	};
});

let rafCallbacks: FrameRequestCallback[] = [];

const flushRaf = (): void => {
	const pending = rafCallbacks;
	rafCallbacks = [];
	for (const cb of pending) {
		cb(performance.now());
	}
};

beforeEach(() => {
	rafCallbacks = [];
	mockUtil.nativePointer = false;
	vi.useFakeTimers();
	vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
		rafCallbacks.push(cb);
		return rafCallbacks.length;
	});
	vi.stubGlobal("cancelAnimationFrame", (id: number): void => {
		rafCallbacks.splice(id - 1, 1);
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

type MockPointerEvent = {
	type: string;
	pointerId: number;
	pointerType: string;
	clientX: number;
	clientY: number;
	shiftKey: boolean;
	altKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
	target: EventTarget | null;
	timeStamp: number;
	button: number;
};

const makeEvent = (
	type: string,
	timeStamp: number,
	options: { pointerId?: number; pointerType?: string; clientX?: number } = {},
): MockPointerEvent => ({
	type,
	pointerId: options.pointerId ?? 1,
	pointerType: options.pointerType ?? "mouse",
	clientX: options.clientX ?? 100,
	clientY: 100,
	shiftKey: false,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	target: {} as EventTarget,
	timeStamp,
	button: 0,
});

/** Container fake whose capture state follows set / release like the DOM's. */
const createCapturingContainer = () => {
	const capturedPointerIds = new Set<number>();
	const container = {
		setPointerCapture: (pointerId: number) => {
			capturedPointerIds.add(pointerId);
		},
		releasePointerCapture: (pointerId: number) => {
			capturedPointerIds.delete(pointerId);
		},
		hasPointerCapture: (pointerId: number) => capturedPointerIds.has(pointerId),
	};
	return { container, capturedPointerIds };
};

const setup = () => {
	const { container, capturedPointerIds } = createCapturingContainer();
	const config: GestureRecognizerConfig = {
		gestureCallback: () => {},
		containerRef: { current: container as unknown as HTMLElement },
		svgRef: { current: null },
		canvasStateRef: {
			current: {
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
				drag: null,
			},
		},
		wrapFrameDispatch: (dispatchFrame) => dispatchFrame(),
	};
	const recognizer = new GestureRecognizer(config);
	const handlers = recognizer.getHandlers();
	const dispatch = (e: MockPointerEvent): void => {
		switch (e.type) {
			case "pointerdown":
				handlers.onPointerDown(e as never);
				break;
			case "pointerup":
				handlers.onPointerUp(e as never);
				break;
			case "pointercancel":
				handlers.onPointerCancel(e as never);
				break;
		}
	};
	return { recognizer, dispatch, capturedPointerIds };
};

describe("GestureRecognizer.isPressHeld", () => {
	it("is false at rest", () => {
		const { recognizer } = setup();

		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is true once a pointerdown batch is processed, not while it is queued", () => {
		const { recognizer, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 1000));
		expect(recognizer.isPressHeld()).toBe(false);

		flushRaf();
		expect(recognizer.isPressHeld()).toBe(true);
	});

	it("is false after pointerup", () => {
		const { recognizer, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 1000));
		flushRaf();
		dispatch(makeEvent("pointerup", 1100));
		flushRaf();

		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is false after pointercancel", () => {
		const { recognizer, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 1000));
		flushRaf();
		dispatch(makeEvent("pointercancel", 1100));
		flushRaf();

		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is false after cancelPendingGesture", () => {
		const { recognizer, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 1000));
		flushRaf();
		recognizer.cancelPendingGesture();

		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is false once a touch long press fires", () => {
		const { recognizer, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 1000, { pointerType: "touch" }));
		flushRaf();
		expect(recognizer.isPressHeld()).toBe(true);

		vi.advanceTimersByTime(LONG_PRESS_DURATION_MS);
		flushRaf();

		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is false during a pinch, although both fingers stay captured", () => {
		const { recognizer, dispatch, capturedPointerIds } = setup();

		dispatch(
			makeEvent("pointerdown", 1000, { pointerId: 1, pointerType: "touch" }),
		);
		flushRaf();
		dispatch(
			makeEvent("pointerdown", 1100, {
				pointerId: 2,
				pointerType: "touch",
				clientX: 200,
			}),
		);
		flushRaf();

		expect([...capturedPointerIds].sort()).toEqual([1, 2]);
		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is false while the press is open but its capture has been lost", () => {
		const { recognizer, dispatch, capturedPointerIds } = setup();

		dispatch(makeEvent("pointerdown", 1000));
		flushRaf();
		capturedPointerIds.delete(1);

		expect(recognizer.isPressHeld()).toBe(false);
	});

	it("is false for a press on a native-pointer element, which is never captured", () => {
		mockUtil.nativePointer = true;
		const { recognizer, dispatch, capturedPointerIds } = setup();

		dispatch(makeEvent("pointerdown", 1000));
		flushRaf();

		expect(capturedPointerIds.size).toBe(0);
		expect(recognizer.isPressHeld()).toBe(false);
	});
});
