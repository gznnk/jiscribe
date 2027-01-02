import type React from "react";
import {
	type Dispatch,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
} from "react";
import { flushSync } from "react-dom";

import type { CanvasGestureHandling } from "../CanvasGestureHandling";
import type { CanvasControllerState } from "../CanvasTypes";
import { isFlingablePanDrag } from "../gestures/handlers/canvas/utils/isFlingablePanDrag";
import { isViewportPanDrag } from "../gestures/handlers/canvas/utils/isViewportPanDrag";
import { GestureRecognizer } from "../gestures/recognizer/GestureRecognizer";
import type {
	GestureCallback,
	PointerEventHandlers,
} from "../gestures/recognizer/GestureRecognizerTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createAdaptiveFrameCommit } from "./utils/createAdaptiveFrameCommit";

// Module scope: react-hooks/purity rejects reading the clock inside a component body,
// even in a closure that only runs later from the recognizer's frame callback.
const readFrameClock = (): number => performance.now();

export type UseGestureRecognizerParams = {
	dispatch: Dispatch<CanvasAction>;
	containerRef: React.RefObject<HTMLElement | null>;
	svgRef: React.RefObject<SVGSVGElement | null>;
	canvasState: CanvasControllerState;
	/**
	 * The canvas's reactive `gestureHandling` prop; stamped onto every GESTURE
	 * action at dispatch time so the handlers see the value the gesture fired
	 * under (the recognizer itself stays unaware of it).
	 */
	gestureHandling: CanvasGestureHandling;
	/**
	 * Whether a mouse / pen move with no button held fires a hover gesture
	 * (the recognizer's shouldEmitHover). Given the latest canvas state at the
	 * moment the move is processed; the latest function passed is the one called.
	 * Omitted = no hover gestures.
	 */
	shouldEmitHover?: (canvasState: CanvasControllerState) => boolean;
};

export type UseGestureRecognizerReturn = {
	pointerHandlers: PointerEventHandlers;
	wheelHandler: (e: WheelEvent) => void;
	resetGestureState: () => void;
	/**
	 * Dispatches the gestures of the pointer events still queued for the next frame,
	 * synchronously (see GestureRecognizer.processPendingBatch), and has the caller's
	 * `flushSync` commit the gestures already dispatched but left to React's scheduler
	 * (createAdaptiveFrameCommit's fallback); a no-op when there are neither. For input
	 * that dispatches outside the recognizer and must land after them.
	 * Not wrapped in `flushSync`: call it inside your own `flushSync` when the following
	 * code reads state those gestures change.
	 */
	processPendingGestures: () => void;
};

/**
 * Creates and owns a single {@link GestureRecognizer} instance, wiring recognized
 * gestures to the reducer via `dispatch` and returning stable pointer/wheel handlers.
 *
 * Lifecycle invariant: one component lifetime = one instance. The ref is set once
 * on the first render and never reset to null, so the handlers memoized below stay
 * valid for the whole lifetime. Effect cleanup only cancels pending work
 * (cancelPendingGesture is non-terminal), which keeps StrictMode's
 * setup→cleanup→setup sequence working with the same instance (#78) while still
 * stopping the RAF callback after a real unmount (#14).
 */
export const useGestureRecognizer = ({
	dispatch,
	containerRef,
	svgRef,
	canvasState,
	gestureHandling,
	shouldEmitHover,
}: UseGestureRecognizerParams): UseGestureRecognizerReturn => {
	// Hold the GestureRecognizer instance in a ref
	const recognizerRef = useRef<GestureRecognizer | null>(null);

	// Ref that always holds the latest canvasState
	const canvasStateRef = useRef<CanvasControllerState>(canvasState);
	canvasStateRef.current = canvasState; // Set the latest value on every render

	// Same pattern for the reactive gestureHandling prop, read at dispatch time
	const gestureHandlingRef = useRef<CanvasGestureHandling>(gestureHandling);
	gestureHandlingRef.current = gestureHandling;

	// Same pattern again: the instance is built once, the predicate may change
	const shouldEmitHoverRef = useRef(shouldEmitHover);
	shouldEmitHoverRef.current = shouldEmitHover;

	// Whether a gesture was dispatched since the last commit
	const hasUncommittedGestureRef = useRef(false);
	useLayoutEffect(() => {
		hasUncommittedGestureRef.current = false;
	});
	const [, forceCommit] = useReducer(
		(commitCount: number) => commitCount + 1,
		0,
	);

	// Lazily initialize the instance into the ref to guarantee "created only once".
	// (useMemo may discard its memoized value and recompute, creating a second
	//  instance; a ref is never discarded. The constructor is side-effect-free, so
	//  render-time creation is safe.)
	// dispatch has stable identity since it comes from useReducer, so it can be safely
	// bound in the initial closure.
	if (recognizerRef.current === null) {
		// Recognized gestures are dispatched to the reducer as GESTURE actions
		// (the GestureRecognizer class itself stays React-independent via the callback contract)
		const gestureCallback: GestureCallback = (gesture) => {
			hasUncommittedGestureRef.current = true;
			dispatch({
				type: "GESTURE",
				gesture,
				gestureHandling: gestureHandlingRef.current,
			});
		};
		recognizerRef.current = new GestureRecognizer({
			gestureCallback,
			containerRef,
			svgRef,
			canvasStateRef,
			// Canvas pan drags may convert to a pinch on a second touch (the "which
			// drags are pans" knowledge stays beside the routing, not the recognizer).
			// The state the policy needs is read here through the ref, so the
			// recognizer passes only the target kind.
			shouldPinchFromDrag: (targetKind) =>
				isViewportPanDrag(targetKind, canvasStateRef.current),
			// A released pan leaves a fling behind instead of stopping dead, read
			// through the same ref as the pinch policy.
			shouldFlingFromDrag: (button, pointerType, targetKind) =>
				isFlingablePanDrag(
					button,
					pointerType,
					targetKind,
					canvasStateRef.current,
				),
			shouldEmitHover: () =>
				shouldEmitHoverRef.current?.(canvasStateRef.current) ?? false,
			// Commit each frame's gestures before that frame paints; on React 19's
			// default lane the commit would land after the paint, one frame late.
			// Heavy documents fall back to the default lane to keep the frame rate.
			wrapFrameDispatch: createAdaptiveFrameCommit({
				commitSynchronously: flushSync,
				now: readFrameClock,
			}),
		});
	}

	// Cleanup cancels pending work only — it must NOT reset the ref to null.
	// StrictMode runs setup→cleanup→setup without re-rendering, so a nulled ref
	// would never be recreated and the memoized handlers would keep pointing at a
	// zombie instance (#78). cancelPendingGesture also covers #14: on a real
	// unmount it cancels the pending RAF so the gesture callback cannot fire.
	useEffect(() => {
		return () => {
			recognizerRef.current?.cancelPendingGesture();
		};
	}, []);

	// Keep the handlers object identity stable so the props passed to child components stay stable
	const handlers = useMemo<UseGestureRecognizerReturn>(
		() => ({
			pointerHandlers: recognizerRef.current!.getHandlers(),
			wheelHandler: recognizerRef.current!.getWheelHandler(),
			resetGestureState: () => recognizerRef.current?.cancelPendingGesture(),
			processPendingGestures: () => {
				recognizerRef.current?.processPendingBatch();
				// flushSync flushes nothing while the only updates pending are ones the
				// scheduler was given; an update of its own takes them along.
				if (hasUncommittedGestureRef.current) {
					forceCommit();
				}
			},
		}),
		[forceCommit],
	);

	return handlers;
};
