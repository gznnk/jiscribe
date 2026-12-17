import type { ObjectDoc, ObjectType } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import React, { memo, useMemo } from "react";

import {
	PREVIEW_STROKE_WIDTH,
	ghostifyPreviewState,
	resolveGhostStroke,
} from "./ghostifyPreviewState";
import { useCanvasTheme } from "../../../../foundation/theme/CanvasThemeContext";
import { theme } from "../../../../foundation/theme/themeTokens";
import type { DragRect, DrawPath, PathPreview } from "../../../CanvasTypes";
import type { CanvasRegistries } from "../../../registries/CanvasRegistries";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { Stencil } from "../../objects/Stencil";
import { SELECTED_HANDLE_STROKE_SCALE } from "../../utils/selectedHandleStrokeScale";
import {
	VERTEX_RING_OPACITY,
	VERTEX_RING_RADIUS,
	VERTEX_RING_STROKE_WIDTH,
} from "../../utils/vertexRing";

type DrawingPreviewOverlayProps = {
	/** The preset the drawing tool is armed with; null when it is not armed */
	preset: Stencil | null;
	/** The bounds being drawn; null until a draw drag starts */
	rect: DragRect | null;
	/** The vertices placed so far (`mode.path`); null while no path is open */
	path: DrawPath | null;
	/** The rubber band's end; null while none is shown, and ignored while `path` is null */
	pathPreview: PathPreview | null;
	/** Divides the start marker's screen-px sizes, as for the vertex handles */
	zoom: number;
};

/**
 * Renders a doc through the shape's own component, ghost-recolored (see
 * ghostifyPreviewState), so the preview cannot drift from the placed result.
 * Uses React.createElement to avoid creating a component variable during render.
 */
const renderGhost = (
	doc: ObjectDoc | null,
	objectType: ObjectType,
	registries: CanvasRegistries,
): React.ReactNode => {
	const component = registries.objectComponent.get(objectType);
	if (!doc || !component) {
		return null;
	}
	return React.createElement(
		component,
		ghostifyPreviewState(registries.objectMapper.toState(doc)),
	);
};

/**
 * The drag bounds become a doc via the same factory used at placement. Null
 * when the shape cannot be drag-drawn (no createDocFromBounds) or the bounds
 * are below the minimum size (createDocFromBounds → null), which is exactly
 * when placement would create nothing.
 */
const createRectPreviewElement = (
	preset: Stencil,
	rect: DragRect,
	registries: CanvasRegistries,
): React.ReactNode => {
	const { objectType, defaultOverrides } = preset;
	const factory = registries.objectFactory.get(objectType);
	if (!factory?.createDocFromBounds) {
		return null;
	}

	const { startX, startY, endX, endY } = rect;
	const doc = factory.createDocFromBounds(
		startX,
		startY,
		endX,
		endY,
		defaultOverrides,
	);
	return renderGhost(doc, objectType, registries);
};

type PathPreviewElementProps = {
	preset: Stencil;
	path: DrawPath;
	pathPreview: PathPreview | null;
	zoom: number;
};

/**
 * The path being placed, through the rubber band's end: the shape's ghost once
 * those points make one (createDocFromPoints), otherwise a line through them in
 * the ghost's stroke (a polygon's first edge); and on top, the first vertex's
 * marker, drawn as a picked vertex handle while a press would close the path on it.
 */
const PathPreviewElement: React.FC<PathPreviewElementProps> = ({
	preset,
	path,
	pathPreview,
	zoom,
}) => {
	const registries = useCanvasRegistries();
	const { handleDimensions } = useCanvasTheme();
	const { objectType, defaultOverrides } = preset;
	const shownPoints: Point[] =
		pathPreview === null ? path.points : [...path.points, pathPreview.point];
	// Runs on every hover frame; its cost (a structuredClone and a UUID) grows
	// with the vertex count only.
	const doc = registries.objectFactory.createDocFromPoints(
		objectType,
		shownPoints,
		defaultOverrides,
	);

	const firstPoint = path.points[0];
	// The stroke the ghost will have, read off a doc with the type's defaults
	// merged in as the ghost's is: the points shown may be too few to make one.
	const ghostStroke = useMemo(
		() =>
			resolveGhostStroke(
				(
					registries.objectFactory.createDoc(
						objectType,
						{ x: 0, y: 0 },
						defaultOverrides,
					) as { stroke?: unknown }
				).stroke,
			),
		[registries, objectType, defaultOverrides],
	);
	const isClosing = pathPreview?.isClosing ?? false;
	const markerStrokeWidth = handleDimensions.anchorStrokeWidth / zoom;

	return (
		<>
			{doc !== null
				? renderGhost(doc, objectType, registries)
				: shownPoints.length >= 2 && (
						<polyline
							data-testid="drawing-preview:line"
							points={shownPoints.map(({ x, y }) => `${x},${y}`).join(" ")}
							fill="none"
							strokeWidth={PREVIEW_STROKE_WIDTH}
							// The color may hold var(--jiscribe-*), so it is applied via style.
							style={{ stroke: ghostStroke }}
						/>
					)}
			{isClosing && (
				<circle
					cx={firstPoint.x}
					cy={firstPoint.y}
					r={VERTEX_RING_RADIUS / zoom}
					fill="none"
					strokeWidth={VERTEX_RING_STROKE_WIDTH / zoom}
					strokeOpacity={VERTEX_RING_OPACITY}
					style={{ stroke: theme.handleAccent }}
				/>
			)}
			<circle
				data-testid="drawing-preview:start"
				data-closing={isClosing}
				cx={firstPoint.x}
				cy={firstPoint.y}
				r={handleDimensions.anchorRadius / zoom}
				strokeWidth={
					isClosing
						? markerStrokeWidth * SELECTED_HANDLE_STROKE_SCALE
						: markerStrokeWidth
				}
				style={{
					fill: isClosing ? theme.handleAccent : theme.handleFill,
					stroke: isClosing ? theme.handleFill : theme.handleAccent,
				}}
			/>
		</>
	);
};

/**
 * Renders the shape-in-progress: during drag-drawing, the shape the bounds
 * make; while a path is placed vertex by vertex, the path through the rubber
 * band (PathPreviewElement). Renders nothing when neither is under way.
 */
const DrawingPreviewOverlayComponent: React.FC<DrawingPreviewOverlayProps> = ({
	preset,
	rect,
	path,
	pathPreview,
	zoom,
}) => {
	const registries = useCanvasRegistries();

	if (preset === null || (rect === null && path === null)) {
		return null;
	}

	// data-testid: the ghost reuses the shape's own component, so it carries
	// data-kind=object like a real object. e2e excludes this subtree to avoid
	// counting the transient preview as a committed object.
	return (
		<g pointerEvents="none" data-testid="drawing-preview">
			{rect !== null
				? createRectPreviewElement(preset, rect, registries)
				: path !== null && (
						<PathPreviewElement
							preset={preset}
							path={path}
							pathPreview={pathPreview}
							zoom={zoom}
						/>
					)}
		</g>
	);
};

export const DrawingPreviewOverlay = memo(DrawingPreviewOverlayComponent);
