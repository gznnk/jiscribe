import { useLayoutEffect, useState } from "react";
import type React from "react";

import { ContentGroup, Svg } from "./CanvasViewStyled";
import { CanvasDefs } from "./defs/CanvasDefs";
import { deriveGridLineColor } from "./layers/background/deriveGridLineColor";
import { Grid } from "./layers/background/Grid";
import type { MovePreview } from "./layers/content/MovePreview";
import { ObjectsRenderer } from "./layers/content/ObjectsRenderer";
import { calcViewportSvgBox } from "./Viewport";
import type { Viewport } from "./Viewport";
import type { CanvasState } from "../states/canvas/CanvasState";

type CanvasViewProps = {
	viewport: Viewport;
	svgRef: React.RefObject<SVGSVGElement | null>;
	children?: React.ReactNode;
	textEditObjectId?: string | null;
	/** Slot the open editor targets, so only that slot's text is hidden (see ObjectsRenderer). */
	editingTextSlotId?: string | null;
	/**
	 * Lets no press reach a drawn shape, foreignObject HTML included, so every
	 * one lands on the viewport behind (default false). Set in draw mode and in
	 * preview.
	 */
	isContentPointerInert?: boolean;
	/**
	 * Hides the drawn scene while leaving it laid out (default false). Set while
	 * the document's faces are being fetched, so the first frame anyone sees is
	 * measured against them rather than the fallback (see useDocFontsPreload);
	 * the ground below it — the background and the grid — keeps showing. An image
	 * export taken inside that window still draws the scene: the hiding is an
	 * emotion class, which buildExportSvg strips from its clone.
	 */
	isContentHidden?: boolean;
	/** IDs to render (see ObjectsRenderer). Omit to render the full tree. */
	renderedObjectIds?: ReadonlySet<string>;
	/** The move drag under way, drawn as a shift of its start states (see ObjectsRenderer). */
	movePreview?: MovePreview;
	/** Render the background grid (default false). See {@link Grid}. */
	showGrid?: boolean;
	/** Base grid spacing in world units (default 25), passed to Grid. */
	gridSize?: number;
	/**
	 * The space the grid is drawn in when it is not that of `objects`: the view
	 * of that space the SVG shows, and the SVG transform from it into the space
	 * of `objects`. Omit to rule the grid in the space of `objects`.
	 */
	gridSpace?: { viewport: Viewport; transform: string };
	/** Drawn over the grid and under every object; its elements are to take no pointer. */
	underlay?: React.ReactNode;
	/**
	 * The theme surface color token (`canvasBg`). Not used directly — it is a
	 * re-derivation trigger: the grid line color is read from the *resolved* SVG
	 * background, and that read must re-run when a theme swap changes this token
	 * (see the layout effect below).
	 */
	surfaceColor?: string;
	/**
	 * What the SVG is painted with, and the grid line color derived from: the
	 * `background` of the outermost document drawn, which is not that of
	 * `objects` while `underlay` draws another document around them.
	 */
	background?: CanvasState["background"];
} & Pick<CanvasState, "objects" | "rootIds">;

/**
 * Not memoized on purpose: Canvas passes the overlay layers as `children`,
 * new JSX every render, so a memo here could never bail out. The heavy part,
 * ObjectsRenderer, keeps its own memo.
 */
export const CanvasView: React.FC<CanvasViewProps> = ({
	objects,
	rootIds,
	viewport,
	svgRef,
	children,
	textEditObjectId,
	editingTextSlotId,
	isContentPointerInert = false,
	isContentHidden = false,
	renderedObjectIds,
	movePreview,
	showGrid = false,
	gridSize = 25,
	gridSpace,
	underlay,
	background,
	surfaceColor,
}) => {
	// A doc-authored surface color paints via the SVG's own background-color
	// (below), so image export — which reads getComputedStyle(svg).backgroundColor
	// — follows it for free. Absent → the styled theme background stays in effect.
	//
	// The grid line is derived from that same *resolved* surface color, so it
	// reads on any background: a doc color, or the theme's canvasBg which may be a
	// CSS var (VSCode) that only resolves in the DOM. Reading getComputedStyle
	// covers every case, so there is no separate grid-line theme token. Re-derive
	// when the doc background or the theme surface token changes. useLayoutEffect
	// (not useEffect) so the color is set before the browser paints — no flash.
	const [gridLineColor, setGridLineColor] = useState("transparent");
	useLayoutEffect(() => {
		const svg = svgRef.current;
		if (svg === null) {
			return;
		}
		const derived = deriveGridLineColor(getComputedStyle(svg).backgroundColor);
		if (derived !== null) {
			setGridLineColor(derived);
		}
	}, [svgRef, background, surfaceColor]);

	const gridViewport = gridSpace?.viewport ?? viewport;
	const grid = showGrid ? (
		<Grid
			zoom={gridViewport.zoom}
			baseGridSize={gridSize}
			color={gridLineColor}
			x={gridViewport.minX}
			y={gridViewport.minY}
			width={gridViewport.width / gridViewport.zoom}
			height={gridViewport.height / gridViewport.zoom}
		/>
	) : null;

	return (
		<Svg
			ref={svgRef}
			{...calcViewportSvgBox(viewport)}
			style={
				background !== undefined ? { backgroundColor: background } : undefined
			}
		>
			<CanvasDefs />
			{grid !== null &&
				(gridSpace === undefined ? (
					grid
				) : (
					<g transform={gridSpace.transform}>{grid}</g>
				))}
			{underlay}
			<ContentGroup
				isContentPointerInert={isContentPointerInert}
				isContentHidden={isContentHidden}
			>
				{/* Traverse rootIds (in z-order) and render objects and connectors interleaved */}
				<ObjectsRenderer
					objects={objects}
					rootIds={rootIds}
					textEditObjectId={textEditObjectId}
					editingTextSlotId={editingTextSlotId}
					renderedObjectIds={renderedObjectIds}
					movePreview={movePreview}
				/>
				{/* Overlay layers injected from parent. These are control UI
				    (selection handles, control frames, snap guides, ...), so they
				    are marked data-canvas-export="exclude" and left out of image export. */}
				<g data-canvas-export="exclude">{children}</g>
			</ContentGroup>
		</Svg>
	);
};
