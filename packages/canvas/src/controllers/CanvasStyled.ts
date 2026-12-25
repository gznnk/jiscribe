import styled from "@emotion/styled";

import type { CanvasGestureHandling } from "./CanvasGestureHandling";
import {
	DRAG_CURSOR_ATTRIBUTE,
	DRAG_CURSOR_PROPERTY,
} from "./hooks/useDragCursorLock";
import { theme } from "../foundation/theme/themeTokens";

type CanvasRootProps = {
	gestureHandling: CanvasGestureHandling;
	/** Whether this is an opened canvas's screen, laid over the file's own. */
	isOverlaid: boolean;
};

type ViewportProps = {
	cursor?: string;
	/**
	 * Whether everything in the viewport a press would pan from shows `grab`
	 * over its own cursor: all but a menu and an element carrying any
	 * `data-gesture` token (a text edit surface included), which keep theirs.
	 */
	isGrabCursorForced: boolean;
	/**
	 * Whether the viewport paints the theme's canvas color itself, under a Container
	 * given a color of its own.
	 */
	isThemeColorPainted: boolean;
};

/**
 * The element `CanvasFile` renders: the full available space, holding the screen of
 * the file's own document and, while a `canvas` object is opened, that one's over it.
 */
export const CanvasStack = styled.div`
	position: relative;
	width: 100%;
	height: 100%;
`;

/**
 * Outermost container of one screen, that takes up full available space and stacks the
 * full-width toolbar (while the chrome is expanded) above the body row (shape
 * library sidebar + canvas viewport + properties sidebar, see CanvasBody) as a
 * flex column.
 *
 * The gesture recognizer's pointerHandlers / pointer capture are attached to this element.
 * By containing both the toolbar (data-kind="menu") and the canvas region,
 * toolbar interactions also flow through the same gesture path.
 *
 * Also the keyboard scope: CanvasScreen.tsx renders this with tabIndex so it can hold
 * focus, and keydown listeners (shortcuts / paste) are attached here instead of
 * `document` — only the focused Canvas handles shortcuts when multiple Canvases
 * share a page. The focus ring is suppressed since focus is a routing concern
 * here, not a visual one.
 */
export const CanvasRoot = styled.div<CanvasRootProps>`
	${(props) =>
		props.isOverlaid ? "position: absolute; inset: 0;" : "position: relative;"}
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	overflow: hidden;
	outline: none;

	/* Touch foundation: without touch-action none, the browser claims touch moves
	   for page pan/zoom and aborts in-progress drags with pointercancel. Scrollable
	   descendants (textarea, help modal body) still pan natively — touch-action is
	   consulted only up to the scrolling element itself. user-select / touch-callout
	   suppress long-press text selection and the OS callout; both inherit, so
	   editable fields opt back in below.

	   Cooperative gesture handling splits touch by what the finger lands on: the
	   background belongs to the host page (both pan axes, so a scrolling document
	   moves past the canvas), while objects, controls and menus claim their own
	   touches below — a drag that starts on a shape must run to the end, never be
	   cancelled into a page scroll halfway. Moving the view itself takes two
	   fingers (the pinch), matching the embedded-map convention; the one-finger
	   background pan is suppressed on the handler side (CanvasEventHandler).
	   Neither value includes pinch-zoom, so pinch keeps zooming the canvas. */
	touch-action: ${(props) =>
		props.gestureHandling === "cooperative" ? "pan-x pan-y" : "none"};
	user-select: none;
	-webkit-user-select: none;
	-webkit-touch-callout: none;

	/* Form controls do not inherit the font by default (the UA gives them its
	   own), which would set every text-bearing button and input in the canvas UI
	   — the context menu's items, the zoom readout, the color picker's Auto and
	   its text field, the sidebar's controls — in a different face from the
	   labels beside them, and, for Japanese, in whatever the OS falls back to.
	   Claimed once here so no panel has to remember it. */
	& button,
	& input,
	& select,
	& textarea {
		font-family: inherit;
	}

	/* The cursor a drag holds (useDragCursorLock), over every element the pointer
	   crosses until release. Important, since nearly every element names its own. */
	&[${DRAG_CURSOR_ATTRIBUTE}],
	&[${DRAG_CURSOR_ATTRIBUTE}] * {
		cursor: var(${DRAG_CURSOR_PROPERTY}) !important;
	}

	/* The per-element claim. Effective as-is for the HTML pieces (menus); for the
	   SVG shape elements Chromium and WebKit ignore touch-action, so the working
	   claim for those is the touchstart guard in useCooperativeTouchClaim. In
	   preview ContentGroup takes it back from the shapes and connectors. */
	${(props) =>
		props.gestureHandling === "cooperative"
			? `[data-kind="object"],
	[data-kind="connector"],
	[data-kind="control"],
	[data-kind="menu"] {
		touch-action: none;
	}`
			: ""}

	/* Same as the Svg style (see CanvasViewStyled): hosts may set
	   font-synthesis: none, which would leave the text editor overlays —
	   rendered outside the SVG — without synthetic italic/bold. */
	font-synthesis: weight style;

	input,
	textarea {
		user-select: text;
		-webkit-user-select: text;
	}
`;

/**
 * Row below the full-width toolbar (the whole root while the toolbar is
 * collapsed into pills), holding the shape library sidebar, the viewport and
 * the properties sidebar side by side (each sidebar only while open).
 * `min-height: 0` lets a sidebar's own list scroll instead of stretching the
 * row past the canvas.
 */
export const CanvasBody = styled.div`
	display: flex;
	flex-direction: row;
	flex: 1 1 auto;
	min-height: 0;
`;

/**
 * Canvas drawing region, the middle flex child of CanvasBody that takes the width
 * the two sidebars leave.
 *
 * Edge-scroll detection is based on this element's rectangle (measured via
 * useContainerResize) and the screen position of the contained SVG
 * (getScreenCTM). Constraining it below the full-width toolbar makes the top
 * edge band align with the "visible top of the canvas"; the collapsed toolbar's
 * pills (the preview's exit too) and the stencil bar are positioned inside
 * it instead, over the canvas.
 */
export const Viewport = styled.div<ViewportProps>`
	position: relative;
	flex: 1 1 auto;
	min-height: 0;
	/* Row flex child: without this the viewport refuses to shrink below its
	   content and the sidebars push it off the right edge. */
	min-width: 0;
	overflow: hidden;
	${(props) => props.cursor && `cursor: ${props.cursor};`}
	${(props) =>
		props.isThemeColorPainted ? `background-color: ${theme.canvasBg};` : ""}

	/* Important, as for the drag cursor in CanvasRoot. The outermost menu or
	   data-gesture element would pass the grab around it on to whatever inside it
	   names no cursor, so it is put back to auto, below any cursor it names
	   itself (:where adds no specificity). */
	${(props) =>
		props.isGrabCursorForced
			? `& *:not([data-kind="menu"], [data-kind="menu"] *, [data-gesture], [data-gesture] *) {
		cursor: grab !important;
	}
	:where(&) :where([data-kind="menu"], [data-gesture]):not(:where([data-kind="menu"], [data-gesture]) *) {
		cursor: auto;
	}`
			: ""}
`;

/**
 * Styled wrapper element for the SVG canvas.
 */
export const Container = styled.div`
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	overflow: hidden;
	background-color: ${theme.canvasBg};
`;

/**
 * Container for HTML elements with fixed size that follow canvas content position.
 * Elements inside maintain their original size regardless of zoom level,
 * but their position tracks the zoomed canvas coordinates.
 *
 * Use case: Object menus, info popovers that appear near canvas objects.
 *
 * Coordinate System:
 * - SVG viewBox: `${minX} ${minY} ${width/zoom} ${height/zoom}`
 * - Canvas object at (cx, cy) appears at screen position: (cx - minX) * zoom
 * - To align HTML elements with canvas objects:
 *   1. Container offset: left = -minX * zoom, top = -minY * zoom
 *   2. Child element position: left = cx * zoom, top = cy * zoom
 *   3. Final screen position: -minX * zoom + cx * zoom = (cx - minX) * zoom ✓
 *
 * Note: Child elements must multiply their canvas coordinates by zoom for positioning.
 *
 * left / top change every frame during pan/zoom, so they are passed via the
 * `style` prop instead of emotion interpolation (which would insert a new CSS
 * rule per value — see #131).
 */
export const ScrollSyncedOverlay = styled.div`
	position: absolute;
	pointer-events: none;
`;

/**
 * Container for HTML elements that follow canvas scroll AND zoom.
 * Used for elements that should scale with the canvas zoom level.
 * Example: Text editors that appear directly on objects.
 *
 * left / top / scale change every frame during pan/zoom, so they are passed
 * via the `style` prop instead of emotion interpolation (see #131).
 */
export const ZoomScaledOverlay = styled.div`
	position: absolute;
	transform-origin: top left;
	pointer-events: none;
`;

/**
 * Container for HTML elements fixed to the viewport.
 * Used for UI elements that stay in fixed positions regardless of canvas scroll/zoom.
 * Example: Menu bars, zoom controls, mini-maps.
 */
export const ViewportOverlay = styled.div`
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	overflow: hidden;
	pointer-events: none;
	user-select: none;
`;
