import type {
	ExtraConnectPoint,
	ConnectPointId,
	GeometryType,
} from "@jiscribe/doc";
import {
	calcConnectPoint,
	calcExtraConnectPoint,
	calcOutwardVector,
} from "@jiscribe/doc";
import { calcNonZeroSign, degreesToRadians } from "@jiscribe/geometry";
import type { Point, Rect, TransformedFrame } from "@jiscribe/geometry";
import { memo } from "react";

import { useCanvasTheme } from "../../../../foundation/theme/CanvasThemeContext";
import { theme } from "../../../../foundation/theme/themeTokens";
import type { ConnectionAnchors as ResolvedConnectionAnchors } from "../../../../rendering/objects/registry/ObjectConnectionAnchorsRegistry";

// Anchor colors may hold var(--jiscribe-*), so they are applied via style
// (fill/stroke) rather than SVG presentation attributes.
const connectionAnchorStyle = {
	fill: theme.connectionAccent,
	stroke: theme.connectionAccent,
	cursor: "crosshair",
} as const;

type ConnectionAnchorsProps = {
	/**
	 * The object ID that owns these anchors.
	 */
	objectId: string;
	/** The frame of the shape to show connection anchors for, as it is drawn (readTransformedFrame). */
	frame: TransformedFrame;
	/**
	 * The type's `features.geometry`, which places the dots on an ellipse's arc
	 * when no outline polygon is given; undefined reads as a rectangle.
	 */
	geometry: GeometryType | undefined;
	/**
	 * The shape's local outline polygon (from ObjectOutlineRegistry). When present,
	 * the anchor dots sit on the true edge instead of the bounding box.
	 */
	outline?: readonly Point[] | null;
	/**
	 * The shape's local anchor region (from ObjectAnchorRegionRegistry). When present,
	 * the anchor dots are centered on that band instead of the bounding box.
	 */
	anchorRegion?: Rect | null;
	/**
	 * The extra connection points the shape's type declares (from
	 * ObjectExtraConnectPointsRegistry), in local coordinates. Each gets a dot of
	 * its own beside the four edge ones.
	 */
	extraConnectPoints?: readonly ExtraConnectPoint[] | null;
	/**
	 * Per-anchor display specs keyed by anchor id (from
	 * ObjectConnectionAnchorsRegistry): a `hidden` anchor gets no dot, and an
	 * `offset` replaces the theme's `connectionAnchorOffset` for that dot.
	 */
	connectionAnchors?: ResolvedConnectionAnchors | null;
	/**
	 * How far the shape's border reaches outside its edge, in world units
	 * (resolveBorderOutset); added to every dot's distance, so the dots stand off
	 * the border's outer side.
	 * @default 0
	 */
	borderOutset?: number;
	/**
	 * Zoom level for adjusting handle sizes.
	 * @default 1
	 */
	zoom?: number;
};

/**
 * ConnectionAnchors component for canvas.
 *
 * Displays the four edge connection anchors of a frame, plus whatever extra ones
 * its type declares, less any its type hides, at the same points a connector would attach to (see
 * calcConnectPoint / calcExtraConnectPoint).
 * These anchors can be dragged to create new connectors.
 *
 * Each anchor has:
 * - data-kind="control" for GestureHandler to identify
 * - data-id=<objectId> + data-action="anchor:<anchorPosition>" for identifying which anchor was interacted with
 */
const ConnectionAnchorsComponent: React.FC<ConnectionAnchorsProps> = ({
	objectId,
	frame,
	geometry,
	outline,
	anchorRegion,
	extraConnectPoints,
	connectionAnchors,
	borderOutset = 0,
	zoom = 1,
}) => {
	const { rotation, scaleX, scaleY } = frame;
	const { handleDimensions } = useCanvasTheme();

	// Adjust sizes based on zoom level to maintain consistent visual size
	const adjustedAnchorRadius = handleDimensions.anchorRadius / zoom;
	const adjustedStrokeWidth = handleDimensions.anchorStrokeWidth / zoom;
	const resolveAdjustedOffset = (anchorId: string): number =>
		(connectionAnchors?.[anchorId]?.offset ??
			handleDimensions.connectionAnchorOffset) /
			zoom +
		borderOutset;
	const topOffset = resolveAdjustedOffset("topCenter");
	const rightOffset = resolveAdjustedOffset("rightCenter");
	const bottomOffset = resolveAdjustedOffset("bottomCenter");
	const leftOffset = resolveAdjustedOffset("leftCenter");

	// Anchors sit where a connector would attach (outline + anchor region aware);
	// the outward-normal offset below is applied on top.
	const edgePoint = (connectPointId: ConnectPointId): Point =>
		calcConnectPoint(frame, connectPointId, geometry, outline, anchorRegion);

	const topEdge = edgePoint("topCenter");
	const rightEdge = edgePoint("rightCenter");
	const bottomEdge = edgePoint("bottomCenter");
	const leftEdge = edgePoint("leftCenter");

	const radians = degreesToRadians(rotation);

	// Calculate anchor positions with offset in the outward normal direction.
	// Math.sign(scaleX/scaleY) corrects the direction when the frame is flipped:
	// - Top/Bottom normals flip with scaleY (scaleY=-1 makes topCenter appear at bottom)
	// - Left/Right normals flip with scaleX (scaleX=-1 makes rightCenter appear at left)
	const signX = calcNonZeroSign(scaleX);
	const signY = calcNonZeroSign(scaleY);

	const topCenterAnchor = {
		x: topEdge.x + signY * Math.sin(radians) * topOffset,
		y: topEdge.y - signY * Math.cos(radians) * topOffset,
	};

	const rightCenterAnchor = {
		x: rightEdge.x + signX * Math.cos(radians) * rightOffset,
		y: rightEdge.y + signX * Math.sin(radians) * rightOffset,
	};

	const bottomCenterAnchor = {
		x: bottomEdge.x - signY * Math.sin(radians) * bottomOffset,
		y: bottomEdge.y + signY * Math.cos(radians) * bottomOffset,
	};

	const leftCenterAnchor = {
		x: leftEdge.x - signX * Math.cos(radians) * leftOffset,
		y: leftEdge.y - signX * Math.sin(radians) * leftOffset,
	};

	// A declared point is pushed off along its own declared outward direction, so
	// the dot clears the shape the same way the edge ones do.
	const extraAnchors = (extraConnectPoints ?? []).map((extraConnectPoint) => {
		const edge = calcExtraConnectPoint(frame, extraConnectPoint);
		const outward = calcOutwardVector(frame, extraConnectPoint.direction);
		const extraOffset = resolveAdjustedOffset(extraConnectPoint.id);
		return {
			position: extraConnectPoint.id,
			point: {
				x: edge.x + outward.x * extraOffset,
				y: edge.y + outward.y * extraOffset,
			},
		};
	});

	const anchors: Array<{
		position: string;
		point: { x: number; y: number };
	}> = [
		// { position: "center", point: { x: cx, y: cy } },
		{ position: "topCenter", point: topCenterAnchor },
		{ position: "rightCenter", point: rightCenterAnchor },
		{ position: "bottomCenter", point: bottomCenterAnchor },
		{ position: "leftCenter", point: leftCenterAnchor },
		...extraAnchors,
	].filter(({ position }) => connectionAnchors?.[position]?.hidden !== true);

	return (
		<g data-layer="connection-anchors">
			{anchors.map(({ position, point }) => (
				<circle
					key={position}
					cx={point.x}
					cy={point.y}
					r={adjustedAnchorRadius}
					strokeWidth={adjustedStrokeWidth}
					data-kind="control"
					data-id={objectId}
					data-action={`anchor:${position}`}
					style={connectionAnchorStyle}
				/>
			))}
		</g>
	);
};

export const ConnectionAnchors = memo(ConnectionAnchorsComponent);
