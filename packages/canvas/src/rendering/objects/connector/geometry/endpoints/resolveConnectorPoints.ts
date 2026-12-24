import type {
	EndpointOwnerShape,
	ExtraConnectPoint,
	CurvedConnectorPath,
} from "@jiscribe/doc";
import {
	resolveConnectorEnds,
	resolveStoredConnectorWaypoints,
	resolveCurvedConnectorPath,
} from "@jiscribe/doc";
import {
	isFrame,
	type Point,
	type Rect,
	type TransformedFrame,
} from "@jiscribe/geometry";

import { readCachedObjectOutline } from "./readCachedObjectOutline";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import { readTransformedFrame } from "../../../../../states/objects/utils/readTransformedFrame";
import type { ObjectAnchorRegionRegistry } from "../../../registry/ObjectAnchorRegionRegistry";
import type { ObjectExtraConnectPointsRegistry } from "../../../registry/ObjectExtraConnectPointsRegistry";
import type { ObjectOutlineRegistry } from "../../../registry/ObjectOutlineRegistry";
import { resolveOrthogonalRoute } from "../routing";

/**
 * Reads a shape's local outline polygon from the registry (readCachedObjectOutline),
 * or null when the shape is not a frame or has no registered outline (rect/ellipse
 * fall through to their analytic handling in resolveEndpoint / adjustToOutline).
 */
const resolveOutline = (
	obj: ObjectState | null | undefined,
	outlineRegistry: Pick<ObjectOutlineRegistry, "get"> | null | undefined,
): readonly Point[] | null => {
	// The registry lookup goes first: most types register no outline, and the
	// frame check reads four fields.
	if (
		!obj ||
		!outlineRegistry ||
		outlineRegistry.get(obj.type) === undefined ||
		!isFrame(obj)
	) {
		return null;
	}
	return readCachedObjectOutline(obj, outlineRegistry) ?? null;
};

/**
 * Reads a shape's local anchor region from the registry, or null when the shape
 * is not a frame or has no registered region (the edge anchors then use the
 * full bounding box).
 */
const resolveAnchorRegion = (
	obj: ObjectState | null | undefined,
	anchorRegionRegistry:
		Pick<ObjectAnchorRegionRegistry, "get"> | null | undefined,
): Rect | null => {
	if (!obj || !anchorRegionRegistry) {
		return null;
	}
	const calculator = anchorRegionRegistry.get(obj.type);
	if (!calculator || !isFrame(obj)) {
		return null;
	}
	return calculator(obj);
};

/**
 * Reads the extra connection points a shape's type declares, or null when the
 * shape is not a frame or has no registered calculator (only the four edge
 * anchors are then offered).
 */
const resolveExtraConnectPoints = (
	obj: ObjectState | null | undefined,
	extraConnectPointsRegistry:
		Pick<ObjectExtraConnectPointsRegistry, "get"> | null | undefined,
): readonly ExtraConnectPoint[] | null => {
	if (!obj || !extraConnectPointsRegistry) {
		return null;
	}
	const calculator = extraConnectPointsRegistry.get(obj.type);
	if (!calculator || !isFrame(obj)) {
		return null;
	}
	return calculator(obj);
};

/**
 * One end's owner with what its type registers on this canvas about where an
 * end lands on it, read once from the registries (the outline through
 * readCachedObjectOutline) for the doc-side resolution to take as values.
 *
 * @param obj - The owner shape; null/undefined for a free endpoint or a missing owner, which reads every declaration as absent
 * @param ownerFrame - `obj` already read by readTransformedFrame, so a caller reading it for the route too
 *   copies it once; null for a free endpoint, a missing owner and an owner that is not a frame, none of which
 *   the doc-side resolution can place an owned end on
 * @param outlineRegistry - Per-canvas ObjectOutlineRegistry; omitted = the outline the owner's geometry implies
 * @param anchorRegionRegistry - Per-canvas ObjectAnchorRegionRegistry; omitted = the full bounding box
 * @param extraConnectPointsRegistry - Per-canvas ObjectExtraConnectPointsRegistry; omitted = the four edge anchors only
 */
export const readEndpointOwnerShape = (
	obj: ObjectState | null | undefined,
	ownerFrame: TransformedFrame | null,
	outlineRegistry?: Pick<ObjectOutlineRegistry, "get"> | null,
	anchorRegionRegistry?: Pick<ObjectAnchorRegionRegistry, "get"> | null,
	extraConnectPointsRegistry?: Pick<
		ObjectExtraConnectPointsRegistry,
		"get"
	> | null,
): EndpointOwnerShape => ({
	frame: ownerFrame,
	geometry: obj?.features?.geometry,
	outline: resolveOutline(obj, outlineRegistry),
	anchorRegion: resolveAnchorRegion(obj, anchorRegionRegistry),
	extraConnectPoints: resolveExtraConnectPoints(
		obj,
		extraConnectPointsRegistry,
	),
});

/**
 * A connector resolved to world coordinates (resolveConnectorPoints). `source`, `waypoints` and
 * `target` are its vertices — where the handles sit, what the segment numbers count — and, unless
 * it is drawn curved, also the line drawn; `curve` is the line drawn for a curved one
 * (listConnectorDrawnLinePoints reads either as one point list).
 */
export type ResolvedConnectorPath = {
	/** The source end. */
	source: Point;
	/** The target end. */
	target: Point;
	/** The vertices between the ends, source → target. */
	waypoints: Point[];
	/** The curves between the vertices for a connector drawn curved (isConnectorDrawnCurved); null otherwise. */
	curve: CurvedConnectorPath | null;
};

/**
 * Pure function that resolves both endpoints of a connector to actual coordinates. It handles
 * endpoint resolution and the outline adjustment for center anchors together. It takes the target
 * shapes individually rather than the whole objects map, so React component memoization stays effective.
 *
 * `waypoints` returns the intermediate points of the drawn path (in world coordinates) in
 * source → target order: the connector's own vertices when it has any (with the two next to the
 * endpoints aligned to them), otherwise the corners the router chose. Endpoint outline adjustment
 * aims toward the adjacent point (or the opposite endpoint if there is none). Everything but the
 * router's choice is resolved by the doc layer (resolveConnectorEnds,
 * resolveStoredConnectorWaypoints, resolveCurvedConnectorPath), which a headless consumer calls
 * the same way. A curved connector's waypoints are its stored vertices, the curve through them
 * coming in `curve`.
 *
 * @param connectorState - The connector state to resolve. Carries both endpoints, routing, and manual points
 * @param sourceObj - The owner shape of the source endpoint. null/undefined if unreferenced (free endpoint) or not found
 * @param targetObj - The owner shape of the target endpoint. null/undefined if unreferenced (free endpoint) or not found
 * @param outlineRegistry - Per-canvas ObjectOutlineRegistry. When provided, non-rect
 *   shapes attach on their true outline; omitted = bounding-box rect/ellipse handling
 * @param anchorRegionRegistry - Per-canvas ObjectAnchorRegionRegistry. When provided, a shape
 *   whose silhouette tapers centers its edge anchors on the declared band; omitted = full bounding box
 * @param extraConnectPointsRegistry - Per-canvas ObjectExtraConnectPointsRegistry. When provided,
 *   an endpoint may name an anchor the shape's type declares itself (the brace's `tip`); omitted =
 *   such an endpoint degrades to the shape's center
 * @returns The resolved source / target points, intermediate waypoints and the curve, or null if resolution fails
 */
export const resolveConnectorPoints = (
	connectorState: ConnectorState,
	sourceObj: ObjectState | null | undefined,
	targetObj: ObjectState | null | undefined,
	outlineRegistry?: Pick<ObjectOutlineRegistry, "get"> | null,
	anchorRegionRegistry?: Pick<ObjectAnchorRegionRegistry, "get"> | null,
	extraConnectPointsRegistry?: Pick<
		ObjectExtraConnectPointsRegistry,
		"get"
	> | null,
): ResolvedConnectorPath | null => {
	// Each end is read once here and handed on, so a type without turnAndFlip is
	// copied once per end rather than once per callee.
	const sourceFrame = sourceObj ? readTransformedFrame(sourceObj) : null;
	const targetFrame = targetObj ? readTransformedFrame(targetObj) : null;
	const sourceShape = readEndpointOwnerShape(
		sourceObj,
		sourceFrame,
		outlineRegistry,
		anchorRegionRegistry,
		extraConnectPointsRegistry,
	);
	const targetShape = readEndpointOwnerShape(
		targetObj,
		targetFrame,
		outlineRegistry,
		anchorRegionRegistry,
		extraConnectPointsRegistry,
	);
	const ends = resolveConnectorEnds(connectorState, sourceShape, targetShape);
	if (!ends) {
		return null;
	}

	const waypoints = resolveStoredConnectorWaypoints(
		connectorState,
		ends,
		sourceShape,
		targetShape,
	);
	if (waypoints !== null) {
		return {
			source: ends.source,
			target: ends.target,
			waypoints,
			curve: resolveCurvedConnectorPath(
				connectorState,
				ends,
				waypoints,
				sourceShape,
				targetShape,
			),
		};
	}

	const path = resolveOrthogonalRoute(
		connectorState.source.anchor,
		connectorState.target.anchor,
		ends.source,
		ends.target,
		sourceFrame,
		targetFrame,
		sourceShape.extraConnectPoints,
		targetShape.extraConnectPoints,
	);
	return {
		source: path[0],
		target: path[path.length - 1],
		waypoints: path.slice(1, -1),
		curve: null,
	};
};

/**
 * The vertices of a resolved connector as one point list: where its handles sit and what its
 * segment numbers index. For a connector not drawn curved this is also the line drawn.
 *
 * @param resolved - What {@link resolveConnectorPoints} returned, past its null check
 * @returns `source`, then the waypoints, then `target`, in world coordinates; a new array each call
 */
export const listConnectorPathPoints = (resolved: {
	source: Point;
	target: Point;
	waypoints: readonly Point[];
}): Point[] => [resolved.source, ...resolved.waypoints, resolved.target];

/**
 * The line a resolved connector is drawn along as one point list: for a curved one its spans'
 * flattened points joined, the point two spans share taken once; otherwise its vertices
 * ({@link listConnectorPathPoints}). What the hit test, the label, the bounds and the culling read.
 *
 * @param resolved - What {@link resolveConnectorPoints} returned, past its null check
 * @returns The points source → target in world coordinates; a new array each call
 */
export const listConnectorDrawnLinePoints = (
	resolved: Pick<
		ResolvedConnectorPath,
		"source" | "target" | "waypoints" | "curve"
	>,
): Point[] => {
	if (resolved.curve === null) {
		return listConnectorPathPoints(resolved);
	}
	const points: Point[] = [];
	resolved.curve.spanPoints.forEach((spanPoints, spanIndex) => {
		for (
			let pointIndex = spanIndex === 0 ? 0 : 1;
			pointIndex < spanPoints.length;
			pointIndex++
		) {
			points.push(spanPoints[pointIndex]);
		}
	});
	return points;
};
