import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GestureRecognizer } from "../GestureRecognizer";
import type {
	Gesture,
	GestureRecognizerConfig,
} from "../GestureRecognizerTypes";
import type * as RecognizerTargeting from "../targeting";
import type * as RecognizerUtils from "../utils";

/**
 * Hover: a mouse / pen pointermove with no pointer pressed, fired only while
 * the injected shouldEmitHover returns true.
 *
 * Each event target carries the GestureTarget it resolves to, so a test can
 * tell which event's target a gesture was resolved from.
 */

type TestTarget = { resolvesTo: RecognizerTargeting.GestureTarget | null };

const mockTargeting = vi.hoisted(() => ({ optedOut: false }));

vi.mock("../targeting", async (importActual) => {
	const actual = await importActual<typeof RecognizerTargeting>();
	return {
		...actual,
		getGestureTarget: (el: Element) => (el as unknown as TestTarget).resolvesTo,
		createGetHovered: () => () => [],
		getInputValue: () => undefined,
		readInputValue: () => undefined,
		isGestureOptedOut: () => mockTargeting.optedOut,
		isNativePointerTarget: () => false,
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
	mockTargeting.optedOut = false;
	vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
		rafCallbacks.push(cb);
		return rafCallbacks.length;
	});
	vi.stubGlobal("cancelAnimationFrame", (id: number): void => {
		rafCallbacks.splice(id - 1, 1);
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const CANVAS_TARGET: TestTarget = {
	resolvesTo: { id: "canvas", kind: "canvas" },
};
const SHAPE_TARGET: TestTarget = {
	resolvesTo: {
		id: "obj-1",
		kind: "object",
		part: "textSlot:body",
		action: "resize:topLeft",
	},
};

const makeEvent = (
	type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
	clientX: number,
	clientY: number,
	timeStamp: number,
	options: {
		pointerId?: number;
		pointerType?: string;
		target?: TestTarget;
		shiftKey?: boolean;
		buttons?: number;
	} = {},
) => ({
	type,
	pointerId: options.pointerId ?? 1,
	pointerType: options.pointerType ?? "mouse",
	clientX,
	clientY,
	shiftKey: options.shiftKey ?? false,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	target: options.target ?? CANVAS_TARGET,
	timeStamp,
	// What a browser reports: -1 on a move, the pressed button on down / up.
	button: type === "pointermove" ? -1 : 0,
	// Held buttons: the primary one from a pointerdown until its pointerup.
	buttons: options.buttons ?? (type === "pointerdown" ? 1 : 0),
});

const setup = (
	options: { shouldEmitHover?: GestureRecognizerConfig["shouldEmitHover"] } = {
		shouldEmitHover: () => true,
	},
) => {
	const events: Gesture[] = [];
	const recognizer = new GestureRecognizer({
		gestureCallback: (g) => events.push(g),
		containerRef: { current: null },
		svgRef: { current: null },
		canvasStateRef: {
			current: {
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
				drag: null,
			},
		},
		shouldEmitHover: options.shouldEmitHover,
		wrapFrameDispatch: (dispatchFrame) => dispatchFrame(),
	});
	const handlers = recognizer.getHandlers();
	const dispatch = (e: ReturnType<typeof makeEvent>): void => {
		switch (e.type) {
			case "pointerdown":
				handlers.onPointerDown(e as never);
				break;
			case "pointermove":
				handlers.onPointerMove(e as never);
				break;
			case "pointerup":
				handlers.onPointerUp(e as never);
				break;
			case "pointercancel":
				handlers.onPointerCancel(e as never);
				break;
		}
	};
	const types = () => events.map((e) => e.type);
	return { events, recognizer, dispatch, types };
};

describe("GestureRecognizer hover", () => {
	it("fires a hover for a mouse move with nothing pressed, at the pointer and on the move's own target", () => {
		const { events, dispatch } = setup();

		dispatch(
			makeEvent("pointermove", 30, 40, 1000, {
				target: SHAPE_TARGET,
				shiftKey: true,
			}),
		);
		flushRaf();

		expect(events).toHaveLength(1);
		const hover = events[0];
		expect(hover).toMatchObject({
			type: "hover",
			pointerType: "mouse",
			button: -1,
			target: SHAPE_TARGET,
			targetId: "obj-1",
			targetKind: "object",
			targetPart: "textSlot:body",
			targetAction: "resize:topLeft",
			start: { x: 30, y: 40 },
			last: { x: 30, y: 40 },
			delta: { x: 0, y: 0 },
			clientStart: { x: 30, y: 40 },
			clientLast: { x: 30, y: 40 },
			clientDelta: { x: 0, y: 0 },
			mods: { shift: true, alt: false, ctrl: false, meta: false },
			time: 1000,
		});
	});

	it("fires a hover for a pen move too", () => {
		const { types, dispatch } = setup();

		dispatch(makeEvent("pointermove", 10, 10, 1000, { pointerType: "pen" }));
		flushRaf();

		expect(types()).toEqual(["hover"]);
	});

	it("leaves the target fields empty over an element with no [data-kind]", () => {
		const { events, dispatch } = setup();

		dispatch(
			makeEvent("pointermove", 10, 10, 1000, {
				target: { resolvesTo: null },
			}),
		);
		flushRaf();

		expect(events).toHaveLength(1);
		expect(events[0].targetId).toBeUndefined();
		expect(events[0].targetKind).toBeUndefined();
	});

	it("fires nothing without the predicate", () => {
		const { types, dispatch } = setup({});

		dispatch(makeEvent("pointermove", 10, 10, 1000));
		flushRaf();

		expect(types()).toEqual([]);
	});

	it("fires nothing while the predicate returns false", () => {
		const { types, dispatch } = setup({ shouldEmitHover: () => false });

		dispatch(makeEvent("pointermove", 10, 10, 1000));
		flushRaf();

		expect(types()).toEqual([]);
	});

	it("fires no hover for a touch move", () => {
		const shouldEmitHover = vi.fn(() => true);
		const { types, dispatch } = setup({ shouldEmitHover });

		dispatch(makeEvent("pointermove", 10, 10, 1000, { pointerType: "touch" }));
		flushRaf();

		expect(types()).toEqual([]);
		expect(shouldEmitHover).not.toHaveBeenCalled();
	});

	it("fires the drag gestures, not a hover, while the pointer is pressed", () => {
		const { events, types, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 0, 0, 1000, { target: SHAPE_TARGET }));
		flushRaf();
		// Under the slop, then past it, then dragging on
		dispatch(makeEvent("pointermove", 1, 0, 1010, { target: CANVAS_TARGET }));
		flushRaf();
		dispatch(makeEvent("pointermove", 20, 0, 1020, { target: CANVAS_TARGET }));
		flushRaf();
		dispatch(makeEvent("pointermove", 40, 0, 1030, { target: CANVAS_TARGET }));
		flushRaf();
		dispatch(makeEvent("pointerup", 40, 0, 1040, { target: CANVAS_TARGET }));
		flushRaf();

		expect(types()).toEqual(["pressed", "dragStart", "drag", "dragEnd"]);
		// Still the press's target, not the one under the moving pointer
		expect(events[2].targetKind).toBe("object");
	});

	it("fires no hover for a mouse move while another pointer is pressed", () => {
		const { types, dispatch } = setup();

		dispatch(
			makeEvent("pointerdown", 0, 0, 1000, {
				pointerId: 1,
				pointerType: "touch",
			}),
		);
		flushRaf();
		dispatch(makeEvent("pointermove", 50, 50, 1010, { pointerId: 2 }));
		flushRaf();

		expect(types()).toEqual(["pressed"]);
	});

	it("fires no hover for a mouse move during a two-finger pinch", () => {
		const { types, dispatch } = setup();

		dispatch(
			makeEvent("pointerdown", 0, 0, 1000, {
				pointerId: 1,
				pointerType: "touch",
			}),
		);
		dispatch(
			makeEvent("pointerdown", 100, 0, 1004, {
				pointerId: 2,
				pointerType: "touch",
			}),
		);
		flushRaf();
		dispatch(makeEvent("pointermove", 50, 50, 1010, { pointerId: 3 }));
		flushRaf();

		expect(types()).toEqual(["pressed", "pressCancel"]);
	});

	it("fires one hover per frame, carrying the last position of the frame", () => {
		const { events, dispatch } = setup();

		dispatch(makeEvent("pointermove", 10, 10, 1000));
		dispatch(makeEvent("pointermove", 20, 20, 1004));
		dispatch(makeEvent("pointermove", 30, 30, 1008));
		flushRaf();

		expect(events.map((e) => e.type)).toEqual(["hover"]);
		expect(events[0].last).toEqual({ x: 30, y: 30 });
		expect(events[0].time).toBe(1008);
	});

	it("leaves click → doubleClick pairing untouched by a hover between the clicks", () => {
		const { types, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 0, 0, 1000));
		dispatch(makeEvent("pointerup", 0, 0, 1000));
		flushRaf();
		dispatch(makeEvent("pointermove", 1, 1, 1050));
		flushRaf();
		dispatch(makeEvent("pointerdown", 1, 1, 1100));
		dispatch(makeEvent("pointerup", 1, 1, 1100));
		flushRaf();

		expect(types()).toEqual([
			"pressed",
			"click",
			"hover",
			"pressed",
			"doubleClick",
		]);
	});

	it("fires a hover for a move after the release in the same frame, in order", () => {
		const { types, dispatch } = setup();

		dispatch(makeEvent("pointerdown", 0, 0, 1000));
		dispatch(makeEvent("pointerup", 0, 0, 1004));
		dispatch(makeEvent("pointermove", 5, 5, 1008));
		flushRaf();

		expect(types()).toEqual(["pressed", "click", "hover"]);
	});

	it("fires no hover for a mouse up or cancel that arrives with nothing pressed", () => {
		const { types, dispatch } = setup();

		dispatch(makeEvent("pointerup", 10, 10, 1000));
		dispatch(makeEvent("pointercancel", 10, 10, 1004));
		flushRaf();

		expect(types()).toEqual([]);
	});

	it("fires no hover while a button is held from a press on an opted-out element", () => {
		const { types, dispatch } = setup();

		// e.g. a text-selection drag on the editing surface: the press never queues
		mockTargeting.optedOut = true;
		dispatch(makeEvent("pointerdown", 0, 0, 1000));
		dispatch(makeEvent("pointermove", 20, 0, 1010, { buttons: 1 }));
		flushRaf();
		dispatch(makeEvent("pointerup", 20, 0, 1020));
		dispatch(makeEvent("pointermove", 30, 0, 1030));
		flushRaf();

		// Only the move after the release
		expect(types()).toEqual(["hover"]);
	});

	it("fires no hover while a button is still held after cancelPendingGesture dropped its press", () => {
		const { types, dispatch, recognizer } = setup();

		dispatch(makeEvent("pointerdown", 0, 0, 1000));
		flushRaf();
		recognizer.cancelPendingGesture();
		dispatch(makeEvent("pointermove", 20, 0, 1010, { buttons: 1 }));
		flushRaf();

		expect(types()).toEqual(["pressed"]);
	});
});
