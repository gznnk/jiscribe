import type { CubicBezier, Point } from "@jiscribe/geometry";

import {
	calcCurvedConnectorSpans,
	flattenCurvedConnectorSpans,
} from "./calcCurvedConnectorSpans";
import { calcEndpointOutwardVector } from "./calcEndpointDirection";
import { isConnectorDrawnCurved } from "./isConnectorDrawnCurved";
import type {
	ConnectorPathFields,
	ResolvedConnectorEnds,
} from "./resolveConnectorEnds";
import type { EndpointOwnerShape } from "../../model/objects/connector/EndpointOwnerShape";

/**
 * The line a curved connector is drawn along, apart from its vertices: the vertices
 * (`[source, ...points, target]`) stay the points it passes through, and these are the curves
 * between them.
 */
export type CurvedConnectorPath = {
	/** One cubic Bézier per pair of adjacent vertices, source → target (calcCurvedConnectorSpans). */
	spans: CubicBezier[];
	/**
	 * Each span flattened into a polyline (flattenCurvedConnectorSpans): list `i` starts at vertex
	 * `i` and ends at vertex `i + 1`.
	 */
	spanPoints: Point[][];
};

/**
 * The cubic Béziers a connector drawn curved (isConnectorDrawnCurved) runs along between its
 * vertices. An end anchored on a side or a connect point leaves perpendicular to it — unsnapped,
 * so a rotated shape's side still sends the line out square to itself
 * (calcEndpointOutwardVector); a center anchor and a free end head straight for the next point.
 *
 * @param connector - The connector; its ends' anchors and its `routing` are read
 * @param ends - What resolveConnectorEnds returned for it
 * @param waypoints - Its vertices between the ends, as resolveStoredConnectorWaypoints returns
 *   them (the stored `points`, unchanged for a line not drawn at right angles)
 * @param sourceShape - The source end's owner, as passed to resolveConnectorEnds
 * @param targetShape - The target end's owner, likewise
 * @returns One span per pair of adjacent vertices (calcCurvedConnectorSpans); null for a
 *   connector not drawn curved
 */
export const resolveCurvedConnectorSpans = (
	connector: ConnectorPathFields,
	ends: ResolvedConnectorEnds,
	waypoints: readonly Point[],
	sourceShape: EndpointOwnerShape,
	targetShape: EndpointOwnerShape,
): CubicBezier[] | null => {
	if (!isConnectorDrawnCurved(connector)) {
		return null;
	}
	return calcCurvedConnectorSpans(
		[ends.source, ...waypoints, ends.target],
		calcEndpointOutwardVector(
			connector.source.anchor,
			sourceShape.frame,
			sourceShape.extraConnectPoints,
		),
		calcEndpointOutwardVector(
			connector.target.anchor,
			targetShape.frame,
			targetShape.extraConnectPoints,
		),
	);
};

/**
 * {@link resolveCurvedConnectorSpans} together with each span flattened
 * (flattenCurvedConnectorSpans): everything the canvas reads off a curved line.
 *
 * @param connector - The connector; its ends' anchors and its `routing` are read
 * @param ends - What resolveConnectorEnds returned for it
 * @param waypoints - Its vertices between the ends, as resolveStoredConnectorWaypoints returns them
 * @param sourceShape - The source end's owner, as passed to resolveConnectorEnds
 * @param targetShape - The target end's owner, likewise
 * @returns The spans and their flattened point lists; null for a connector not drawn curved
 */
export const resolveCurvedConnectorPath = (
	connector: ConnectorPathFields,
	ends: ResolvedConnectorEnds,
	waypoints: readonly Point[],
	sourceShape: EndpointOwnerShape,
	targetShape: EndpointOwnerShape,
): CurvedConnectorPath | null => {
	const spans = resolveCurvedConnectorSpans(
		connector,
		ends,
		waypoints,
		sourceShape,
		targetShape,
	);
	return spans === null
		? null
		: { spans, spanPoints: flattenCurvedConnectorSpans(spans) };
};
