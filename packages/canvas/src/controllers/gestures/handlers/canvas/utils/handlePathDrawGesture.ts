import { calcEuclideanDistance } from "@jiscribe/geometry";

import { lockAndSnapDrawPoint } from "./lockAndSnapDrawPoint";
import type {
	CanvasControllerState,
	CanvasMode,
	DrawPath,
	PathPreview,
} from "../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { finishPathDraw } from "../../../../utils/finishPathDraw";
import { EMPTY_SELECTION } from "../../../../utils/uiState/emptySelection";
import { NORMAL_MODE } from "../../../../utils/uiState/normalMode";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { resolveSnapCandidates } from "../../utils/snap/resolveSnapCandidates";

/**
 * How near the first vertex (screen px) a press closes the path on it, once
 * the path holds as many vertices as its type needs.
 */
export const PATH_CLOSE_THRESHOLD_PX = 8;

type DrawMode = Extract<CanvasMode, { kind: "draw" }>;

/** The armed tool with its path open. */
type PathDrawMode = DrawMode & { path: DrawPath };

const hasPath = (value: DrawMode): value is PathDrawMode =>
	value.path !== undefined;

/**
 * Where a vertex placed at the pointer lands, as a {@link PathPreview}: on the
 * first vertex when a press there closes the path, otherwise locked by Shift to
 * an axis through the last vertex and snapped (lockAndSnapDrawPoint). One
 * resolution for the rubber band and the vertex a press places, so the press
 * lands where the band pointed.
 */
const resolvePathVertex = (
	state: CanvasControllerState,
	mode: PathDrawMode,
	event: CanvasEvent,
	registries: Pick<ICanvasRegistries, "objectFactory">,
): PathPreview => {
	const { points, snapCandidates } = mode.path;
	const { zoom } = state.viewport;
	const firstPoint = points[0];
	// Distance first, so the factory is asked only near the first vertex.
	const isClosing =
		calcEuclideanDistance(
			event.last.x,
			event.last.y,
			firstPoint.x,
			firstPoint.y,
		) *
			zoom <=
			PATH_CLOSE_THRESHOLD_PX &&
		registries.objectFactory.createDocFromPoints(
			mode.preset.objectType,
			points,
		) !== null;
	if (isClosing) {
		return {
			point: { x: firstPoint.x, y: firstPoint.y },
			snapFeedback: null,
			axisLockFeedback: null,
			isClosing: true,
		};
	}

	const resolved = lockAndSnapDrawPoint(points[points.length - 1], event, {
		lockAxis: event.mods.shift,
		zoom,
		snapCandidates,
	});
	const hasSnapped =
		resolved.snapFeedback.x.length > 0 || resolved.snapFeedback.y.length > 0;
	return {
		point: resolved.point,
		snapFeedback: hasSnapped ? resolved.snapFeedback : null,
		axisLockFeedback: resolved.axisLockFeedback,
		isClosing: false,
	};
};

/**
 * Places a vertex where the release resolves to, or finishes the path when it
 * closes on the first vertex. A release resolving onto the last vertex adds
 * nothing.
 */
const placePathVertex = (
	state: CanvasControllerState,
	mode: PathDrawMode,
	event: CanvasEvent,
	registries: Pick<ICanvasRegistries, "objectFactory" | "objectMapper">,
): CanvasControllerState => {
	const { points } = mode.path;
	const vertex = resolvePathVertex(state, mode, event, registries);

	if (vertex.isClosing) {
		// A polygon closes by its type; a polyline stays open, so it ends on a
		// copy of its first vertex. Only the two built-in types are told apart:
		// any other type drawn vertex by vertex is taken as closing by its type.
		const closedPoints =
			mode.preset.objectType === "polyline"
				? [...points, vertex.point]
				: points;
		return finishPathDraw(
			{
				...state,
				mode: { ...mode, path: { ...mode.path, points: closedPoints } },
			},
			registries,
		);
	}

	const lastPoint = points[points.length - 1];
	if (vertex.point.x === lastPoint.x && vertex.point.y === lastPoint.y) {
		return state.pathPreview === null ? state : { ...state, pathPreview: null };
	}
	return {
		...state,
		mode: {
			...mode,
			path: { ...mode.path, points: [...points, vertex.point] },
		},
		pathPreview: null,
	};
};

/**
 * Opens the path on the first vertex where the click landed, unsnapped like a
 * draw drag's start. The snap candidates every later vertex uses are taken here.
 */
const startPath = (
	state: CanvasControllerState,
	mode: DrawMode,
	event: CanvasEvent,
): CanvasControllerState => {
	const { snapCandidates, dragStartCaches } = resolveSnapCandidates(state);
	return {
		...state,
		mode: {
			...mode,
			path: {
				points: [{ x: event.last.x, y: event.last.y }],
				snapCandidates,
			},
		},
		pathPreview: null,
		dragStartCaches,
		selection: EMPTY_SELECTION,
		multiSelectGroup: null,
	};
};

/**
 * CanvasEventHandler's answer to the events that place a polyline's or
 * polygon's vertices one at a time (`mode.path`). It is handed every `hover`,
 * and the left-button events on the background while a tool is armed and
 * either a path is open or the event is a click; a draw drag with no path open
 * stays CanvasEventHandler's.
 *
 * - No path: a click on a type that draws vertex by vertex
 *   (`supportsPathDrawing`) opens one on its first vertex and clears the
 *   selection; a click on any other type disarms the tool
 * - `hover`: the rubber band (`pathPreview`) follows the pointer on the
 *   background and is dropped over anything else, such as the toolbar, and
 *   while Space is held for a pan (`isPanKeyHeld`)
 * - `dragStart`: nothing; the drag stays inert
 * - `drag`: the rubber band follows the pointer, except on touch, which has none
 * - `click` / `dragEnd`: a vertex is placed where the release resolves to, or
 *   the path is finished (finishPathDraw) when the release closes it on its
 *   first vertex
 * - `doubleClick`: the path is finished as it stands; the first release of the
 *   pair has placed its vertex as a click
 *
 * @param state - The state the event arrived on
 * @param event - The event, already routed to CanvasEventHandler
 * @param registries - `objectFactory` tells which types draw vertex by vertex
 *   and builds the finished shape, `objectMapper` turns it into state
 * @returns `state` itself when nothing changes, among them every event while
 *   no tool is armed, and a hover off the background or with Space held while
 *   no rubber band is shown
 */
export const handlePathDrawGesture = (
	state: CanvasControllerState,
	event: CanvasEvent,
	registries: Pick<ICanvasRegistries, "objectFactory" | "objectMapper">,
): CanvasControllerState => {
	const { mode } = state;
	if (mode.kind !== "draw") {
		return state;
	}
	if (!hasPath(mode)) {
		if (event.type !== "click") {
			return state;
		}
		return registries.objectFactory.supportsPathDrawing(mode.preset.objectType)
			? startPath(state, mode, event)
			: { ...state, mode: NORMAL_MODE, pathPreview: null };
	}

	switch (event.type) {
		case "hover":
			// With Space held the next press pans instead of placing a vertex.
			if (event.targetKind !== "canvas" || state.isPanKeyHeld) {
				return state.pathPreview === null
					? state
					: { ...state, pathPreview: null };
			}
			return {
				...state,
				pathPreview: resolvePathVertex(state, mode, event, registries),
			};

		case "drag":
			if (event.pointerType === "touch") {
				return state;
			}
			return {
				...state,
				pathPreview: resolvePathVertex(state, mode, event, registries),
			};

		case "click":
		case "dragEnd":
			return placePathVertex(state, mode, event, registries);

		case "doubleClick":
			return finishPathDraw(state, registries);

		default:
			return state;
	}
};
