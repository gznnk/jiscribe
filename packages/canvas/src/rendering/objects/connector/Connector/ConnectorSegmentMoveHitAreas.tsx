import {
	calcEuclideanDistance,
	calcPolylineLength,
	type Point,
} from "@jiscribe/geometry";
import { memo } from "react";

import {
	ConnectorSegmentMoveHitArea,
	ConnectorSpanMoveHitArea,
} from "./ConnectorStyled";
import { isConnectorSegmentFreelyMovable } from "../../../../states/objects/connector/isConnectorSegmentFreelyMovable";
import { formatPolygonPoints } from "../../utils/formatPolygonPoints";
import { LINE_HIT_STROKE_WIDTH } from "../../utils/hitStrokeWidth";

// Bands of two segments overlap around the vertex they share, so a segment shorter than the band
// width sits entirely inside that overlap and cannot be aimed at. Below this length a segment gets
// no band; the vertex handles are what is actually under the pointer there.
const MIN_SEGMENT_LENGTH = LINE_HIT_STROKE_WIDTH;

type ConnectorSegmentMoveHitAreasProps = {
	/** The connector's object ID, used to address the gesture at this connector. */
	id: string;
	/** The vertices, endpoints included (`[source, ...points, target]`); the band numbers index its segments. */
	points: readonly Point[];
	/**
	 * For a curved connector, each segment's curve flattened (list `i` from `points[i]` to
	 * `points[i + 1]`): the band of a segment is then laid along its curve and measured along it.
	 * Omitted = the straight segments of `points`.
	 */
	spanPoints?: readonly (readonly Point[])[];
	/** Whether the source endpoint has no owner shape, so it moves with the segment. */
	sourceIsFree: boolean;
	/** Whether the target endpoint has no owner shape, so it moves with the segment. */
	targetIsFree: boolean;
	/**
	 * Suppresses hit testing, matching the connector's own hit area (export / preview renders).
	 * @default false
	 */
	disablePointerEvents?: boolean;
};

/**
 * Invisible bands that make a straight connector's segments draggable anywhere on the canvas, from
 * anywhere along their length.
 *
 * Only the segments that can actually move get one (see isConnectorSegmentFreelyMovable) — a
 * segment with an end pinned to a shape carries no band, so the cursor over it stays the connector's
 * own and promises nothing. There is no marker to aim at: the affordance is the cursor.
 *
 * The band is a transparent stroke rather than the rectangle the orthogonal bands use, since a
 * straight segment runs at any angle. It is as wide as the connector's own hit area, so picking up a
 * segment feels the same as clicking the line.
 *
 * Drawn with the connector rather than in the selection controls, for the reasons in
 * ConnectorSegmentSlideHitAreas — and being drawn before the label leaves the label on top. The
 * midpoint insert handles do sit over these bands while the connector is selected, so the middle of
 * a segment adds a vertex (crosshair) and the rest of it moves the segment (move); the two are
 * distinguished by the cursor.
 *
 * A curved connector's segment is its span of the curve, and its band follows that curve
 * (`spanPoints`).
 *
 * Each band carries data-kind="connector", data-id=<id> and data-action="segment-move:<segmentIndex>",
 * indexing the vertices.
 */
const ConnectorSegmentMoveHitAreasComponent: React.FC<
	ConnectorSegmentMoveHitAreasProps
> = ({
	id,
	points,
	spanPoints,
	sourceIsFree,
	targetIsFree,
	disablePointerEvents = false,
}) => {
	const segmentIndices: number[] = [];
	for (let i = 0; i <= points.length - 2; i++) {
		if (
			!isConnectorSegmentFreelyMovable(
				i,
				points.length,
				sourceIsFree,
				targetIsFree,
			)
		) {
			continue;
		}
		const start = points[i];
		const end = points[i + 1];
		const segmentLength = spanPoints
			? calcPolylineLength(spanPoints[i])
			: calcEuclideanDistance(start.x, start.y, end.x, end.y);
		if (segmentLength < MIN_SEGMENT_LENGTH) {
			continue;
		}
		segmentIndices.push(i);
	}

	return (
		<>
			{segmentIndices.map((segmentIndex) => {
				const gestureAttributes = {
					"data-kind": "connector",
					"data-id": id,
					"data-action": `segment-move:${segmentIndex}`,
					disablePointerEvents,
				};
				if (spanPoints) {
					return (
						<ConnectorSpanMoveHitArea
							key={segmentIndex}
							points={formatPolygonPoints(spanPoints[segmentIndex])}
							{...gestureAttributes}
						/>
					);
				}
				const start = points[segmentIndex];
				const end = points[segmentIndex + 1];
				return (
					<ConnectorSegmentMoveHitArea
						key={segmentIndex}
						x1={start.x}
						y1={start.y}
						x2={end.x}
						y2={end.y}
						{...gestureAttributes}
					/>
				);
			})}
		</>
	);
};

export const ConnectorSegmentMoveHitAreas = memo(
	ConnectorSegmentMoveHitAreasComponent,
);
