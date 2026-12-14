import { isPoly } from "@jiscribe/doc";
import {
	calcFrameKeyPoints,
	calcPolyKeyPoints,
	isTransformedFrame,
} from "@jiscribe/geometry";
import type { FrameKeyPoints, TransformedFrame } from "@jiscribe/geometry";

import { readPolyBoundsPoints } from "../../../states/utils/readPolyBoundsPoints";
import type { CanvasGestureHandling } from "../../CanvasGestureHandling";
import type {
	CanvasControllerState,
	DragStartSnapshot,
	KeyPointsCache,
} from "../../CanvasTypes";
import { limitViewScroll } from "./utils/limitViewScroll";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { buildObjectBBoxes } from "../../utils/extent/buildObjectBBoxes";
import type { Gesture } from "../recognizer/GestureRecognizerTypes";
import { calcSnapCandidates } from "./utils/snap/calcSnapCandidates";
import { ZOOM } from "../../utils/camera/zoom";
import { buildSelectedIdsWithDescendants } from "../../utils/tree/buildSelectedIdsWithDescendants";
import { createInertDrag } from "../../utils/uiState/createInertDrag";
import { isPreviewPanTarget } from "../../utils/uiState/previewState";
import type { CanvasEvent, EventType } from "../registry/GestureHandlerTypes";

/**
 * Event types that should open a drag and freeze its start snapshot.
 * Add new event start types here as needed.
 */
const EVENT_START_TYPES: readonly EventType[] = ["dragStart"] as const;

/**
 * Event types that close out a gesture: the drag, with everything it holds, is
 * dropped, which lets the settling flatten the copy-on-write objects view
 * (settleTransition). Committing is not part of it —
 * the handler that edited the document has already advanced `commitVersion`
 * (see commitEdit).
 *
 * Not only ends of drags. A click and a double click are whole gestures of their
 * own (the recognizer emits exactly one of dragEnd / click / doubleClick per
 * release), and a handler can answer one by writing through a copy-on-write
 * view (a style swatch), which history and persistence must not see as a view.
 */
const EVENT_CLOSE_OUT_TYPES: readonly EventType[] = [
	"dragEnd",
	"click",
	"doubleClick",
] as const;

/**
 * Main gesture router.
 * Converts low-level gestures to high-level canvas events and routes them to appropriate handlers.
 * Also manages the drag lifecycle (opened on dragStart, dropped on dragEnd).
 * Never advances commitVersion itself: the handlers that edit do (see
 * commitEdit), an open text edit's commit included (see CanvasDrag).
 *
 * Routing uses the canvas's own gesture handler registry, passed in via
 * `registries` (populated when its bundle is built by `createCanvasRegistries`).
 * In preview every event not on a menu is routed to the canvas background.
 */
export const handleGesture = (
	state: CanvasControllerState,
	gesture: Gesture,
	registries: CanvasRegistries,
	gestureHandling?: CanvasGestureHandling,
): CanvasControllerState => {
	// The end of a fling is a pure state transition — nothing to route, and no
	// handler could tell it apart from a frame that merely moved zero pixels.
	if (gesture.type === "inertialScrollEnd") {
		return state.inertialScrolling
			? { ...state, inertialScrolling: false }
			: state;
	}

	// No handler takes a hover yet. Stopped here so that one on the background
	// does not reach CanvasEventHandler's press path (the text-edit commit).
	if (gesture.type === "hover") {
		return state;
	}

	let nextState = state;

	// Convert Gesture to CanvasEvent
	// wheel is converted to scroll/zoom, inertialScroll to scroll, pinch to zoom
	// (+ a derived scroll below), others are passed through
	let canvasEvent: CanvasEvent;
	if (gesture.type === "wheel") {
		if (gesture.mods.ctrl) {
			// One fixed-factor step per wheel event, from the deltaY sign alone
			canvasEvent = {
				...gesture,
				type: "zoom",
				zoomScale:
					(gesture.scrollDelta?.deltaY ?? 0) > 0
						? ZOOM.OUT_FACTOR
						: ZOOM.IN_FACTOR,
				scrollDelta: undefined,
			} as CanvasEvent;
		} else {
			canvasEvent = { ...gesture, type: "scroll" } as CanvasEvent;
		}
	} else if (gesture.type === "inertialScroll") {
		// The fling after a released pan moves the view exactly as a wheel scroll
		// does, with no modifier branch: it comes from no device event, so nothing
		// about it may mean zoom.
		canvasEvent = { ...gesture, type: "scroll" } as CanvasEvent;
	} else if (gesture.type === "pinch") {
		// zoomScale rides on the gesture; last (the finger midpoint) is the anchor
		canvasEvent = {
			...gesture,
			type: "zoom",
			scrollDelta: undefined,
		} as CanvasEvent;
	} else {
		canvasEvent = gesture as CanvasEvent;
	}
	canvasEvent = { ...canvasEvent, gestureHandling };
	// In preview a press anywhere but on a menu pans, so it is routed as one on
	// the background whatever it landed on. A menu keeps its own handler: the one
	// mounted in preview is the exit (PreviewExitButton).
	if (isPreviewPanTarget(state, canvasEvent.targetKind)) {
		canvasEvent = {
			...canvasEvent,
			targetKind: "canvas",
			targetId: "canvas",
			targetPart: undefined,
			targetAction: undefined,
		};
	}

	// Open the drag on event start
	if (EVENT_START_TYPES.includes(canvasEvent.type)) {
		// Read the carried-over keyPoints and recompute only the objects that changed by reference comparison
		const oldCache = state.dragStartCaches.keyPoints;
		const newCache: KeyPointsCache = {};
		let cacheChanged = false;
		const keyPoints: Record<string, FrameKeyPoints> = {};

		for (const [id, obj] of Object.entries(state.objects)) {
			const cached = oldCache[id];
			if (cached && cached.stateRef === obj) {
				// Cache hit: same reference, so keyPoints are unchanged
				newCache[id] = cached;
				keyPoints[id] = cached.keyPoints;
			} else {
				// Cache miss: recompute
				let computed: FrameKeyPoints | undefined;
				if (isTransformedFrame(obj)) {
					computed = calcFrameKeyPoints(obj as TransformedFrame);
				} else if (isPoly(obj) && obj.type !== "connector") {
					const kp = calcPolyKeyPoints(readPolyBoundsPoints(obj));
					if (kp) {
						computed = kp;
					}
				}
				if (computed) {
					newCache[id] = { stateRef: obj, keyPoints: computed };
					keyPoints[id] = computed;
					cacheChanged = true;
				}
				// Objects without a frame (e.g. connectors) are not included in newCache
			}
		}

		// Detect deleted-object entries (newCache is built from state.objects, so they are excluded automatically)
		if (Object.keys(newCache).length !== Object.keys(oldCache).length) {
			cacheChanged = true;
		}

		// keyPoints for multiSelectGroup (recomputed every time since it depends on selection state)
		if (state.multiSelectGroup && isTransformedFrame(state.multiSelectGroup)) {
			keyPoints[state.multiSelectGroup.id] = calcFrameKeyPoints(
				state.multiSelectGroup as TransformedFrame,
			);
		}

		// Recompute snapCandidates only when the keyPoints cache changed
		const snapCandidates =
			cacheChanged || !state.dragStartCaches.snapCandidates
				? calcSnapCandidates(state.objects, keyPoints)
				: state.dragStartCaches.snapCandidates;

		// Precompute the ID set of selected objects plus all descendants (to avoid recomputing on every drag event)
		// If a handler changes the selection after dragStart, ObjectEventHandler overwrites it
		const selectedIdsWithDescendants = buildSelectedIdsWithDescendants(
			state.selection.objectIds,
			state.objects,
		);

		// Flatten keyPoints into per-object root-level bboxes (groups = union of children),
		// so the marquee drag hot path never recomputes bboxes per frame (issue #124).
		const bboxes = buildObjectBBoxes(state.objects, keyPoints);

		const startSnapshot: DragStartSnapshot = {
			objects: state.objects,
			keyPoints,
			bboxes,
			snapCandidates,
			selectedIds: state.selection.objectIds,
			selectedIdsWithDescendants,
			multiSelectGroup: state.multiSelectGroup,
			viewport: state.viewport,
		};

		nextState = {
			...state,
			dragStartCaches: { keyPoints: newCache, snapCandidates },
			// One no handler takes up stays inert (see createInertDrag).
			drag: createInertDrag(startSnapshot),
		};
	}

	// Raised by every fling frame (idempotent) and lowered by the end gesture
	// above, so it spans the whole fling however many frames it takes.
	if (gesture.type === "inertialScroll" && !nextState.inertialScrolling) {
		nextState = { ...nextState, inertialScrolling: true };
	}

	// Collect events to process (original + derived)
	const derivedEvents: CanvasEvent[] = [canvasEvent];

	// Edge scroll: If drag has scrollDelta, add a scroll event
	if (canvasEvent.type === "drag" && gesture.scrollDelta) {
		derivedEvents.push({
			...canvasEvent,
			type: "scroll",
			targetKind: "canvas",
		});
	}

	// Pinch: the pan component follows the zoom as a scroll event. Order matters —
	// the zoom anchors at the midpoint first, then the pan applies at the new zoom.
	if (gesture.type === "pinch" && gesture.scrollDelta) {
		derivedEvents.push({
			...canvasEvent,
			type: "scroll",
			scrollDelta: gesture.scrollDelta,
		});
	}

	// Process all events
	for (const event of derivedEvents) {
		nextState = registries.gestureHandler.handle(nextState, event, registries);
	}

	// Close out the gesture
	if (EVENT_CLOSE_OUT_TYPES.includes(canvasEvent.type)) {
		// A click is the most frequent gesture there is and hardly any of them
		// close a drag, so the rebuild is skipped rather than handing React a new
		// state reference per click. The copy-on-write objects view is left for
		// the settling to flatten (settleTransition), whose steps still narrow
		// their scans to what the drag wrote.
		if (nextState.drag !== null) {
			nextState = { ...nextState, drag: null };
		}
	}

	// Last, so it sees the camera every handler of this gesture has settled on
	// (history recording is handled by canvasReducer).
	return limitViewScroll(nextState, state, gesture, registries);
};
