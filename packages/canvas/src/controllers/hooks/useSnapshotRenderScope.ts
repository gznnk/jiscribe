import { type RefObject, useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { WritableCanvasZoomStore } from "./utils/createCanvasZoomStore";
import type { ExportableCanvasState } from "./utils/resolveExportOptions";
import type { SnapshotRenderScope } from "../utils/SnapshotRenderScope";

/** What a DOM snapshot (export) needs drawn while it clones the SVG. */
export type SnapshotRequest = {
	/** Rendered in place of the culled set. */
	renderScope: SnapshotRenderScope;
	/**
	 * The whole file as state (projectWholeFileState), for a `wholeFile` export
	 * made while the person is inside a canvas object: the live SVG draws the
	 * nested document, so the file is drawn a second time, unseen, and that
	 * drawing is cloned. Omitted, the live SVG is.
	 */
	wholeFileState?: ExportableCanvasState;
};

/** A {@link SnapshotRequest} for the file drawn a second time (WholeFileDrawing's props). */
export type WholeFileSnapshot = {
	state: ExportableCanvasState;
	renderScope: SnapshotRenderScope;
};

/**
 * Runs a snapshot with what it asked for drawn, so that a path cloning the SVG
 * DOM (export) sees every object, or exactly the ones it means to draw. The tree
 * is committed before the snapshot runs; the synchronous part of the snapshot
 * must complete the clone. What was drawn for it goes afterwards, also when the
 * snapshot throws.
 *
 * `snapshot` is handed the `<svg>` to clone. Throws without running it when that
 * is not in the DOM, which for the file drawn a second time is also when React is
 * already rendering or committing.
 */
export type WithSnapshotRenderScope = <T>(
	request: SnapshotRequest,
	snapshot: (svg: SVGSVGElement) => T,
) => T;

type UseSnapshotRenderScopeResult = {
	/**
	 * What the running snapshot asked the live SVG to render, or null while none
	 * runs on it (see resolveRenderedObjectIds).
	 */
	snapshotRenderScope: SnapshotRenderScope | null;
	/** The file to draw a second time, or null while no snapshot asks for it. */
	wholeFileSnapshot: WholeFileSnapshot | null;
	/** For the `<svg>` the file is drawn in a second time. */
	wholeFileSvgRef: RefObject<SVGSVGElement | null>;
	withSnapshotRenderScope: WithSnapshotRenderScope;
};

/** The mounted `<svg>`, or a throw in place of a snapshot of nothing. */
const readMountedSvg = (
	svgRef: RefObject<SVGSVGElement | null>,
): SVGSVGElement => {
	if (svgRef.current === null) {
		throw new Error(
			"[Canvas] nothing to take a snapshot of: the svg it clones is not mounted. An export of the whole file cannot be started while React is rendering or committing",
		);
	}
	return svgRef.current;
};

/**
 * Owns what a DOM snapshot (export) renders while it clones the canvas's SVG:
 * the live drawing in another render scope, or a second drawing of the whole
 * file, for which the live one is left as it is.
 *
 * @param svgRef - The live canvas `<svg>`; null until CanvasView mounts
 * @param zoomStore - The live drawing's, raised into its snapshot state while
 *   that one is cloned, so a text hidden for being too small at the current zoom
 *   is drawn into the clone
 */
export const useSnapshotRenderScope = (
	svgRef: RefObject<SVGSVGElement | null>,
	zoomStore: WritableCanvasZoomStore,
): UseSnapshotRenderScopeResult => {
	const [snapshotRenderScope, setSnapshotRenderScope] =
		useState<SnapshotRenderScope | null>(null);
	const [wholeFileSnapshot, setWholeFileSnapshot] =
		useState<WholeFileSnapshot | null>(null);
	const wholeFileSvgRef = useRef<SVGSVGElement>(null);

	const withSnapshotRenderScope = useCallback<WithSnapshotRenderScope>(
		({ renderScope, wholeFileState }, snapshot) => {
			if (wholeFileState !== undefined) {
				flushSync(() => {
					setWholeFileSnapshot({ state: wholeFileState, renderScope });
				});
				try {
					return snapshot(readMountedSvg(wholeFileSvgRef));
				} finally {
					// Gone before anything can paint, focus or press it
					flushSync(() => {
						setWholeFileSnapshot(null);
					});
				}
			}
			flushSync(() => {
				setSnapshotRenderScope(renderScope);
				zoomStore.setSnapshotRendering(true);
			});
			try {
				return snapshot(readMountedSvg(svgRef));
			} finally {
				setSnapshotRenderScope(null);
				zoomStore.setSnapshotRendering(false);
			}
		},
		[svgRef, zoomStore],
	);
	return {
		snapshotRenderScope,
		wholeFileSnapshot,
		wholeFileSvgRef,
		withSnapshotRenderScope,
	};
};
