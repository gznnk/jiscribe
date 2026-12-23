import type { Point } from "@jiscribe/geometry";
import type React from "react";

import type { Viewport } from "../../../rendering/Viewport";

export type Mods = {
	shift: boolean;
	alt: boolean;
	ctrl: boolean;
	meta: boolean;
};

export type GestureType =
	| "pressed"
	| "dragStart"
	| "drag"
	| "dragEnd"
	| "click"
	| "doubleClick"
	| "wheel"
	| "pinch"
	// Touch only: a press held for LONG_PRESS_DURATION_MS within the drag slop.
	// Ends the gesture — the pointerup that follows fires nothing (no click).
	| "longPress"
	// Ends a press that had not confirmed a drag without a release: its pointer
	// was cancelled, or a second touch turned it into a pinch (fired before the
	// first pinch). Never fired for a press that got a dragEnd. Never becomes a
	// CanvasEvent: handleGesture only lowers isPressHeld on it.
	| "pressCancel"
	// One per frame while the fling left by a released pan drag decays
	// (shouldFlingFromDrag).
	// No pointer is down: it carries scrollDelta only, and handleGesture converts
	// it to a scroll canvas event.
	| "inertialScroll"
	// Fired once when the fling ends, however it ends (decayed away, interrupted by
	// fresh input, aborted). Moves nothing — it exists so consumers can tell the
	// fling is over, which no single frame reveals. Never becomes a CanvasEvent.
	| "inertialScrollEnd"
	// Mouse / pen only: a pointermove with no button held and no press or pinch
	// under way, thinned to one per frame as drag is, and only while
	// shouldEmitHover returns true. button is
	// -1; start and last are both the pointer position; the target is the element
	// under it, resolved as at pointerdown.
	| "hover";

export type HoveredElement = {
	id: string;
	kind: string;
	/** Nearest [data-part] within the element (a model part address); see GestureTarget. */
	part?: string;
	/** Nearest [data-action] within the element (what pressing it starts); see GestureTarget. */
	action?: string;
};

export type ScrollDelta = {
	deltaX: number;
	deltaY: number;
};

/**
 * Snapshot of the most recent click, used as the reference for doubleClick detection.
 * GestureRecognizer retains it on each single click and compares it against the next click.
 * clientPos is used for distance comparison and is held in client (screen) coordinates
 * to make it zoom-independent.
 */
export type ClickSnapshot = {
	time: number;
	clientPos: Point;
	// DOM button number of the press that produced the click (0 left / 1 middle /
	// 2 right). Only primary-button clicks pair into a double click.
	button: number;
	// "mouse" | "pen" | "touch"; from the press that produced the click. Selects
	// the double-click distance threshold (touch gets the wider one).
	pointerType?: string;
	// The pressed element's [data-action]; undefined when it carried none. Not
	// compared: a pair is a double click whatever its two presses landed on. It is
	// handed on as Gesture.firstClickAction.
	targetAction?: string;
};

export type Gesture = {
	type: GestureType;
	// "mouse" | "pen" | "touch"; fixed at pointerdown, or on a hover taken from the
	// move itself. Absent on wheel gestures.
	// Consumers branch on it where an operation's meaning differs by input device
	// (e.g. a touch canvas drag pans instead of area-selecting).
	pointerType?: string;
	target: EventTarget | null;
	targetId?: string;
	targetKind?: string;
	targetPart?: string; // Model part address of the target ([data-part]), e.g. "textSlot:title"
	targetAction?: string; // What pressing the target starts ([data-action]), e.g. "segment-move:0" for a connector's segment band
	start: Point; // SVG coordinates
	last: Point; // SVG coordinates
	delta: Point; // SVG coordinates
	clientStart: Point; // Client (screen) coordinates
	clientLast: Point; // Client (screen) coordinates
	clientDelta: Point; // Client (screen) coordinates
	mods: Mods;
	// Lazy + memoized hover state. document.elementsFromPoint forces a layout flush,
	// and during drags only connection-anchor handling reads it, so the hit test runs
	// only when a handler actually calls this (at most once per gesture event) (#123).
	getHovered: () => HoveredElement[];
	time: number;
	button: number;
	zoomScale?: number; // Optional multiplicative zoom factor (wheel: fixed step from the deltaY sign; pinch: distance ratio since the last pinch event)
	scrollDelta?: ScrollDelta; // Optional scroll delta in screen px (wheel, edge scrolling, pinch pan)
	inputValue?: string; // Optional input value from native-pointer elements (data-gesture="native-pointer")
	// doubleClick only: targetAction of the click that opened the pair, for a
	// consumer whose elements can move under the pointer between the two presses.
	// Undefined on a doubleClick whose first click landed on no [data-action].
	firstClickAction?: string;
};

export type GestureCallback = (gesture: Gesture) => void;

export type PointerEventHandlers = {
	onPointerDown: React.PointerEventHandler<HTMLElement>;
	onPointerMove: React.PointerEventHandler<HTMLElement>;
	onPointerUp: React.PointerEventHandler<HTMLElement>;
	onPointerCancel: React.PointerEventHandler<HTMLElement>;
};

/**
 * The slice of canvas state the recognizer reads. Narrower than the controller
 * state on purpose: the full state is structurally assignable to this, so callers
 * pass their existing ref unchanged.
 */
export type RecognizerCanvasState = {
	/**
	 * Current pan/zoom; the client→world conversion (getWorldPoint), edge-proximity
	 * detection and the zoom that divides screen-px scroll deltas into SVG units
	 * all read it, so every gesture is derived from the same state the scroll
	 * handlers increment — not from the rendered DOM, which may lag a frame.
	 */
	viewport: Viewport;
	/**
	 * The drag in progress, null when none is. Its `edgeScrollEnabled` says
	 * whether a drag near the container edge auto-scrolls the viewport; false (or
	 * no drag) makes the drag stop at the edge.
	 */
	drag: { edgeScrollEnabled: boolean } | null;
};

export type GestureRecognizerConfig = {
	gestureCallback: GestureCallback;
	containerRef: React.RefObject<HTMLElement | null>;
	svgRef: React.RefObject<SVGSVGElement | null>;
	/** Latest canvas state, read at gesture time. The recognizer touches only viewport and drag.edgeScrollEnabled. */
	canvasStateRef: React.RefObject<RecognizerCanvasState>;
	/**
	 * Policy consulted when a second touch arrives during a confirmed drag:
	 * return true to close the drag with dragEnd and convert it into a pinch
	 * (viewport pans), false to keep ignoring the extra touch (object drags,
	 * shape drawing — #25). Consulted only after dragStart; pinch entry before a
	 * drag confirms is unconditional. Omitted = never convert mid-drag. Keeps
	 * the consumer's routing knowledge ("which drags are pans") out of the
	 * recognizer (the canvas injects handlers/canvas/utils/isViewportPanDrag).
	 * Any state the decision needs is closed over by the injecting side.
	 *
	 * @param targetKind - The drag's data-kind target fixed at pointerdown;
	 *   undefined for a press with no [data-kind] ancestor.
	 */
	shouldPinchFromDrag?: (targetKind: string | undefined) => boolean;
	/**
	 * Policy consulted when a confirmed drag is released: return true when it was
	 * a viewport pan that should fling on (inertialScroll gestures until the speed
	 * decays away), false to stop where it was released. Omitted = never fling. Keeps "which drags are pans" with the consumer's routing, like
	 * shouldPinchFromDrag (the canvas injects
	 * handlers/canvas/utils/isFlingablePanDrag).
	 *
	 * @param button - DOM button number fixed at pointerdown (0 left / 1 middle /
	 *   2 right).
	 * @param pointerType - The press's pointer type fixed at pointerdown
	 *   (`"mouse"` / `"pen"` / `"touch"`); undefined when the event carried none.
	 * @param targetKind - The drag's data-kind target fixed at pointerdown;
	 *   undefined for a press with no [data-kind] ancestor.
	 */
	shouldFlingFromDrag?: (
		button: number,
		pointerType: string | undefined,
		targetKind: string | undefined,
	) => boolean;
	/**
	 * Policy consulted on each mouse / pen pointermove that arrives with no
	 * button held (DOM `buttons` 0) and no press or pinch under way: return true
	 * to fire it as a hover gesture. Omitted =
	 * never hover, and such moves are dropped. Called when the move is
	 * processed (in the frame's batch), after the cheaper checks have passed.
	 * Any state the decision needs is closed over by the injecting side, like
	 * shouldFlingFromDrag.
	 */
	shouldEmitHover?: () => boolean;
	/**
	 * Wraps everything the recognizer dispatches from one animation frame (an event
	 * batch, or one fling frame), so the consumer can commit it synchronously before
	 * that frame paints (the canvas injects an adaptive `flushSync` commit, see
	 * createAdaptiveFrameCommit). processPendingBatch does not go through it;
	 * committing that drain is the caller's job.
	 *
	 * @param dispatchFrame - The frame's work; must be called exactly once,
	 *   synchronously, before the wrapper returns.
	 */
	wrapFrameDispatch: (dispatchFrame: () => void) => void;
};
