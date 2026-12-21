import { calcNestedCanvasFit } from "@jiscribe/doc";
import type React from "react";
import { memo, useId, useLayoutEffect, useMemo } from "react";

import {
	NestedCanvasDrawingGroup,
	NestedCanvasHitRect,
	NestedCanvasOutline,
} from "./NestedCanvasStyled";
import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import { ObjectsRenderer } from "../../../layers/content/ObjectsRenderer";
import type { CanvasZoomStore } from "../../CanvasZoomStoreContext";
import {
	CanvasZoomStoreContext,
	useCanvasZoomStoreContext,
} from "../../CanvasZoomStoreContext";
import {
	DocumentSurfaceContext,
	useDocumentSurface,
} from "../../DocumentSurfaceContext";
import { useFontsLoadedNonceContext } from "../../FontsLoadedNonceContext";
import { LabelBackdropStoreContext } from "../../LabelBackdropStoreContext";
import { useNestedCanvasContentReader } from "../../NestedCanvasContentReaderContext";
import type { NestedCanvasContent } from "../../NestedCanvasContentReaderContext";
import { resolveDocumentSurface } from "../../utils/resolveDocumentSurface";

type NestedCanvasProps = NestedCanvasState;

/**
 * The id of a frame's clip path: `url(#…)` is document-global, so it carries
 * this component's own React id (two canvases may show one file) and the object
 * id, escaped one character at a time so that distinct ids stay distinct.
 */
const buildClipPathId = (reactId: string, objectId: string): string => {
	const escape = (value: string): string =>
		value.replace(
			/[^A-Za-z0-9-]/g,
			(character) => `_${character.charCodeAt(0).toString(16)}_`,
		);
	return `nestedCanvas-${escape(reactId)}-${escape(objectId)}-clip`;
};

/** A zoom store whose zoom is scaled by a factor that can change after it is made. */
type ScaledZoomStore = CanvasZoomStore & {
	/** Sets the factor, notifying the subscribers when it changes. */
	setScale: (scale: number) => void;
};

/**
 * The outer canvas's zoom store with the zoom the nested drawing is seen at:
 * the outer zoom times the fit's scale, so a nested text too small to read is
 * dropped as an outer one is (useIsTextLegible). One store serves a frame for
 * its lifetime, so a resize re-renders only the texts whose legibility flips.
 *
 * @param initialScale - The fit's scale when the store is made; later ones
 *   arrive through `setScale`
 */
const createScaledZoomStore = (
	outerZoomStore: CanvasZoomStore,
	initialScale: number,
): ScaledZoomStore => {
	let scale = initialScale;
	const listeners = new Set<() => void>();
	return {
		subscribe: (listener) => {
			listeners.add(listener);
			const unsubscribeOuter = outerZoomStore.subscribe(listener);
			return () => {
				listeners.delete(listener);
				unsubscribeOuter();
			};
		},
		getZoom: () => outerZoomStore.getZoom() * scale,
		isSnapshotRendering: outerZoomStore.isSnapshotRendering,
		setScale: (nextScale) => {
			if (nextScale === scale) {
				return;
			}
			scale = nextScale;
			for (const listener of [...listeners]) {
				listener();
			}
		},
	};
};

type NestedCanvasDrawingProps = {
	content: NestedCanvasContent;
	/** The fit as an SVG transform, from the nested space to the outer one. */
	transform: string;
	/** The nested document's surface, for its labels' knockout. */
	surface: string;
	/** The zoom store the nested drawing reads, already scaled and kept for the frame's lifetime; null outside a `<Canvas>`. */
	zoomStore: CanvasZoomStore | null;
};

/**
 * The nested document's objects, drawn by a second ObjectsRenderer in their
 * own space. Memoized on the content, so an outer object moving re-renders
 * none of it; a resize changes only the transform on the wrapper.
 *
 * The subtree reads its own surface and zoom, and no label backdrop: an inner
 * label is no key of the outer canvas's backdrop store. An inner auto label
 * therefore knocks out in the nested surface even where an outer frame's fill
 * shows through a document with no background of its own
 * (docs/08-rendering-and-theme.md).
 */
const NestedCanvasDrawingComponent: React.FC<NestedCanvasDrawingProps> = ({
	content,
	transform,
	surface,
	zoomStore,
}) => (
	<NestedCanvasDrawingGroup transform={transform} data-nested-canvas-drawing="">
		<DocumentSurfaceContext value={surface}>
			<CanvasZoomStoreContext value={zoomStore}>
				<LabelBackdropStoreContext value={null}>
					<ObjectsRenderer
						objects={content.objects}
						rootIds={content.rootIds}
					/>
				</LabelBackdropStoreContext>
			</CanvasZoomStoreContext>
		</DocumentSurfaceContext>
	</NestedCanvasDrawingGroup>
);

const NestedCanvasDrawing = memo(NestedCanvasDrawingComponent);

const NestedCanvasComponent: React.FC<NestedCanvasProps> = ({
	id,
	cx,
	cy,
	width,
	height,
	doc,
}) => {
	const x = cx - width / 2;
	const y = cy - height / 2;
	const reactId = useId();
	const clipPathId = buildClipPathId(reactId, id);

	const readContent = useNestedCanvasContentReader();
	// An invalidation signal, not an argument: a face landing moves the text
	// measurement on, and the reader then maps the document again.
	const fontsLoadedNonce = useFontsLoadedNonceContext();
	const content = useMemo(
		() => readContent?.(doc) ?? null,
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[readContent, doc, fontsLoadedNonce],
	);

	const fit = calcNestedCanvasFit(
		{ x, y, width, height },
		content?.paddedContentBox ?? null,
	);
	const outerZoomStore = useCanvasZoomStoreContext();
	const zoomStore = useMemo(
		() =>
			outerZoomStore === null
				? null
				: createScaledZoomStore(outerZoomStore, fit.scale),
		// The scale at creation only: later ones go through setScale, keeping the
		// store, and so the context value, for the frame's lifetime.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[outerZoomStore],
	);
	useLayoutEffect(() => {
		zoomStore?.setScale(fit.scale);
	}, [zoomStore, fit.scale]);
	// What shows through a nested document of no surface of its own is the outer one.
	const outerSurface = useDocumentSurface();
	const surface = useMemo(
		() => resolveDocumentSurface(doc.background, outerSurface),
		[doc.background, outerSurface],
	);

	return (
		<g>
			<defs>
				<clipPath id={clipPathId}>
					<rect x={x} y={y} width={width} height={height} />
				</clipPath>
			</defs>
			<g clipPath={`url(#${clipPathId})`}>
				{doc.background !== undefined && (
					<rect
						x={x}
						y={y}
						width={width}
						height={height}
						fill={doc.background}
					/>
				)}
				{content !== null && (
					<NestedCanvasDrawing
						content={content}
						transform={`translate(${fit.offsetX} ${fit.offsetY}) scale(${fit.scale})`}
						surface={surface}
						zoomStore={zoomStore}
					/>
				)}
			</g>
			<NestedCanvasOutline
				data-canvas-export="exclude"
				x={x}
				y={y}
				width={width}
				height={height}
			/>
			<NestedCanvasHitRect
				data-kind="object"
				data-id={id}
				x={x}
				y={y}
				width={width}
				height={height}
				tabIndex={0}
			/>
		</g>
	);
};

/**
 * Renders a nested canvas: its document's background and objects fitted into
 * the frame (calcNestedCanvasFit) and clipped to it, the thin outline the screen
 * alone shows, and on top the rect that takes the pointer, so a press anywhere
 * on the frame — inner drawing included — selects the frame.
 */
export const NestedCanvas = memo(NestedCanvasComponent);
