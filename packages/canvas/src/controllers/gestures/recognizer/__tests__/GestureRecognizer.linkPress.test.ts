import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GestureRecognizer } from "../GestureRecognizer";
import type { Gesture } from "../GestureRecognizerTypes";
import type * as RecognizerTargeting from "../targeting";
import type * as RecognizerUtils from "../utils";

/**
 * A press in a link: when the recognizer captures its pointer, which decides whether
 * the browser still opens the link, and what the canvas can ask about a press the
 * browser goes on from (isLatestPressDrag) or takes over (cancelPress).
 */

const mockUtil = vi.hoisted(() => ({ nativePointer: false }));

// Replace only the DOM/layout-dependent utilities; isLinkTarget is the real one.
vi.mock("../targeting", async (importActual) => {
	const actual = await importActual<typeof RecognizerTargeting>();
	return {
		...actual,
		getGestureTarget: () => ({ id: "canvas", kind: "canvas" }),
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
	};
});

let rafCallbacks: FrameRequestCallback[] = [];

const flushRaf = (): void => {
	const pending = rafCallbacks;
	rafCallbacks = [];
	for (const callback of pending) {
		callback(performance.now());
	}
};

beforeEach(() => {
	rafCallbacks = [];
	mockUtil.nativePointer = false;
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

/** An element inside a link, and one that is not, by what `closest` finds from it. */
const LINK_ELEMENT = {
	closest: (selector: string) => (selector === "a[href]" ? {} : null),
} as unknown as EventTarget;
const PLAIN_ELEMENT = { closest: () => null } as unknown as EventTarget;

type PointerInit = {
	target?: EventTarget;
	x?: number;
	pointerId?: number;
	pointerType?: string;
	button?: number;
	/** DOM `buttons`; the primary one held unless given */
	buttons?: number;
};

const setup = () => {
	const events: Gesture[] = [];
	const captured: number[] = [];
	const container = {
		setPointerCapture: (pointerId: number) => captured.push(pointerId),
		hasPointerCapture: (pointerId: number) => captured.includes(pointerId),
		releasePointerCapture: () => {},
	} as unknown as HTMLElement;
	const recognizer = new GestureRecognizer({
		gestureCallback: (gesture) => events.push(gesture),
		containerRef: { current: container },
		svgRef: { current: null },
		canvasStateRef: {
			current: {
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
				drag: null,
			},
		},
		wrapFrameDispatch: (dispatchFrame) => dispatchFrame(),
	});
	const handlers = recognizer.getHandlers();
	const send = (
		type: "down" | "move" | "up" | "cancel" | "leave",
		init: PointerInit = {},
	): void => {
		const event = {
			type: `pointer${type}`,
			pointerId: init.pointerId ?? 1,
			pointerType: init.pointerType ?? "mouse",
			clientX: init.x ?? 0,
			clientY: 0,
			shiftKey: false,
			altKey: false,
			ctrlKey: false,
			metaKey: false,
			target: init.target ?? LINK_ELEMENT,
			timeStamp: performance.now(),
			button: init.button ?? 0,
			buttons: init.buttons ?? 1,
		} as never;
		const handlerOfType = {
			down: handlers.onPointerDown,
			move: handlers.onPointerMove,
			up: handlers.onPointerUp,
			cancel: handlers.onPointerCancel,
			leave: handlers.onPointerLeave,
		}[type];
		handlerOfType(event);
	};
	return { recognizer, send, captured, types: () => events.map((e) => e.type) };
};

describe("GestureRecognizer: when a press is captured", () => {
	it("captures a press off a link as it is taken, before any move", () => {
		const { send, captured } = setup();

		send("down", { target: PLAIN_ELEMENT });
		flushRaf();

		expect(captured).toEqual([1]);
	});

	for (const [pointerType, moveInSlop, moveToDrag] of [
		["mouse", 2, 4],
		["pen", 2, 4],
		["touch", 9, 11],
	] as const) {
		it(`leaves a ${pointerType} press in a link uncaptured through its click`, () => {
			const { send, captured, types } = setup();

			send("down", { pointerType });
			flushRaf();
			send("move", { pointerType, x: moveInSlop });
			flushRaf();
			send("up", { pointerType, x: moveInSlop });
			flushRaf();

			expect(captured).toEqual([]);
			expect(types()).toEqual(["pressed", "click"]);
		});

		it(`captures a ${pointerType} press in a link once it is a drag`, () => {
			const { send, captured, types } = setup();

			send("down", { pointerType });
			flushRaf();
			send("move", { pointerType, x: moveToDrag });
			flushRaf();

			expect(captured).toEqual([1]);
			expect(types()).toEqual(["pressed", "dragStart"]);
		});
	}

	it("captures both touches of a pinch whose first landed in a link", () => {
		const { send, captured, types } = setup();

		send("down", { pointerType: "touch" });
		flushRaf();
		send("down", { pointerType: "touch", pointerId: 2, x: 100 });
		flushRaf();

		expect(captured).toEqual([1, 2]);
		expect(types()).toEqual(["pressed", "pressCancel"]);
	});
});

describe("GestureRecognizer: a press in a link that is cancelled", () => {
	it("ends with pressCancel, and the next press is taken", () => {
		const { send, types } = setup();

		send("down", { pointerType: "touch" });
		flushRaf();
		send("cancel", { pointerType: "touch" });
		flushRaf();
		expect(types()).toEqual(["pressed", "pressCancel"]);

		send("down", { pointerType: "touch", pointerId: 2 });
		flushRaf();
		expect(types()).toEqual(["pressed", "pressCancel", "pressed"]);
	});
});

describe("GestureRecognizer: a held press leaving the container", () => {
	it("captures a press in a link at once, not on the next frame", () => {
		const { send, captured } = setup();

		send("down");
		flushRaf();
		send("leave");

		expect(captured).toEqual([1]);
	});

	it("captures a press in a link whose pointerdown still waits for its frame", () => {
		const { send, captured } = setup();

		send("down");
		send("leave");

		expect(captured).toEqual([1]);
	});

	it("captures nothing for a pointer that only hovered or was let go", () => {
		const { send, captured } = setup();

		send("leave", { buttons: 0 });
		send("down");
		flushRaf();
		send("up", { buttons: 0 });
		send("leave", { buttons: 0 });

		expect(captured).toEqual([]);
	});

	it("leaves a press off a link to its frame", () => {
		const { send, captured, types } = setup();

		send("down", { target: PLAIN_ELEMENT });
		send("leave", { target: PLAIN_ELEMENT });
		expect(types()).toEqual([]);

		flushRaf();
		expect(types()).toEqual(["pressed"]);
		expect(captured).toEqual([1]);
	});

	it("leaves a slider's press uncaptured", () => {
		mockUtil.nativePointer = true;
		const { send, captured } = setup();

		send("down", { target: PLAIN_ELEMENT });
		flushRaf();
		send("leave", { target: PLAIN_ELEMENT });

		expect(captured).toEqual([]);
	});
});

describe("GestureRecognizer.isLatestPressDrag", () => {
	it("holds from the move that confirms the drag, past the release, to the next press", () => {
		const { recognizer, send } = setup();
		expect(recognizer.isLatestPressDrag()).toBe(false);

		send("down");
		flushRaf();
		expect(recognizer.isLatestPressDrag()).toBe(false);

		send("move", { x: 50 });
		flushRaf();
		// Back where it started: the drag it became is what counts.
		send("move", { x: 0 });
		flushRaf();
		send("up", { x: 0 });
		flushRaf();
		expect(recognizer.isLatestPressDrag()).toBe(true);

		send("down");
		flushRaf();
		expect(recognizer.isLatestPressDrag()).toBe(false);
	});

	it("tells of a drag over before its frame once the pending batch is processed", () => {
		const { recognizer, send } = setup();

		send("down");
		send("move", { x: 50 });
		send("up", { x: 50 });
		recognizer.processPendingBatch();

		expect(recognizer.isLatestPressDrag()).toBe(true);
	});
});

describe("GestureRecognizer.cancelPress", () => {
	it("ends a press still queued with pressCancel, and the release that comes late fires nothing", () => {
		const { recognizer, send, types } = setup();

		send("down", { button: 2 });
		recognizer.cancelPress();
		expect(types()).toEqual(["pressed", "pressCancel"]);

		send("up", { button: 2 });
		flushRaf();
		expect(types()).toEqual(["pressed", "pressCancel"]);
	});

	it("ends a drag with dragEnd, as a pointercancel does", () => {
		const { recognizer, send, types } = setup();

		send("down");
		flushRaf();
		send("move", { x: 50 });
		flushRaf();
		recognizer.cancelPress();

		expect(types()).toEqual(["pressed", "dragStart", "dragEnd"]);
	});

	it("does nothing with no press held, so the next one is taken as usual", () => {
		const { recognizer, send, types } = setup();

		recognizer.cancelPress();
		send("down");
		send("up");
		flushRaf();

		expect(types()).toEqual(["pressed", "click"]);
	});
});
