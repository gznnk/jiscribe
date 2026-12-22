import type { ViewDoc, ViewOpenMode } from "@jiscribe/doc";
import { resolveViewPadding } from "@jiscribe/doc";
import type { Dimensions } from "@jiscribe/geometry";
import { type Dispatch, type RefObject, useLayoutEffect, useRef } from "react";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { EnteredCanvas } from "../CanvasTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { calcInitialCameraFromView } from "../utils/camera/calcInitialCameraFromView";
import { OUTSIDE_ZOOM_RANGE } from "../utils/camera/zoom";
import { calcContentBounds } from "../utils/extent/calcContentBounds";
import type { VisualExtentRegistries } from "../utils/extent/VisualExtentRegistries";

type InitialViewOpenOptions = {
	/**
	 * The document's `view`, or undefined when the host passed
	 * `initialConfig.viewport` — its camera outranks the document's intent, so the
	 * caller withholds the declaration rather than this hook re-deciding.
	 */
	view: ViewDoc | undefined;
	/**
	 * The canvas object the person is inside of, null outside. While it is set,
	 * `view` and `objects` are the nested document's and nothing is framed.
	 */
	enteredCanvas: EnteredCanvas | null;
	/** The canvas area whose measured box the fit is computed against. */
	containerRef: RefObject<HTMLDivElement | null>;
	/**
	 * The viewport size the reducer currently holds. Not what the fit is measured
	 * against — the DOM box is, since at mount this is still the mapper's
	 * placeholder and nothing tells the two apart. It is here as the signal that
	 * the box may have changed, so a canvas that had no extent on the first pass
	 * (a hidden tab) tries again when its size arrives.
	 */
	viewportSize: Dimensions;
	/** The mapped objects whose extent is fitted. */
	objects: Record<string, ObjectState>;
	/**
	 * Per-canvas registries measuring what is drawn, so shapes drawing outside their
	 * geometry box and connector routes leaving their owners are framed too.
	 */
	visualExtentRegistries: VisualExtentRegistries;
	/** The Canvas reducer's dispatch. */
	dispatch: Dispatch<CanvasAction>;
};

/**
 * Serializes the part of a `view` the framing actually reads — the open mode and
 * the resolved padding — with a fixed field order, so declarations that read the
 * same produce the same key regardless of object identity, key order, or
 * explicit-zero padding sides.
 */
const stringifyFramingIntent = (view: ViewDoc, open: ViewOpenMode): string => {
	const { top, right, bottom, left } = resolveViewPadding(view.padding);
	return `${open}/${top},${right},${bottom},${left}`;
};

/**
 * Applies the document's `view.open` as the canvas's starting camera, once per
 * document.
 *
 * A fit needs the container's real size, which the state does not carry at mount
 * — the mapper seeds a placeholder, and useContainerResize measures the real box
 * in its own layout effect. So the box is measured here too, in a layout effect,
 * and dispatched together with the camera (SET_VIEWPORT), which puts both into
 * one commit before the first paint instead of fitting against the placeholder
 * and correcting afterwards.
 *
 * "Once" is counted per framing declaration, compared by *content*, not by the
 * `view` object's identity. A host that keeps the document outside the canvas
 * (the VSCode extension delegates undo/redo to the editor) re-parses and resends
 * the whole doc on every change, so a fresh `view` object arrives even when the
 * declaration did not change — going by identity would re-frame on every
 * host-side undo/redo and overwrite the camera the sync deliberately preserves
 * (SYNC_EXTERNAL keeps the viewport). The flip side is accepted: a document
 * whose framing reads the same as one already answered is treated as the same
 * intent and not re-framed, even when it is a different document.
 * Every declaration ever answered stays answered (a set, not the latest one
 * alone): undo across a document load brings a *previously framed* declaration
 * back, and re-framing it would overwrite the camera the history restore
 * deliberately preserves. The camera moves only for an intent not seen before.
 *
 * A container with no extent yet (a hidden tab, a parent still resolving its
 * layout) is not guessed at: nothing is applied and nothing is marked done, so
 * the next size the canvas learns about runs this again. The camera is therefore
 * either the document's or the default — never a fit against a size that was not
 * real.
 *
 * Nor is anything applied or marked done inside a canvas object: the camera there
 * is the one the person came in with, and a declaration of the nested document
 * must not count as answered for an outer one that reads the same.
 *
 * @param options - The declaration to honor, what to measure, and what to fit;
 *   see {@link InitialViewOpenOptions}
 */
export const useInitialViewOpen = ({
	view,
	enteredCanvas,
	containerRef,
	viewportSize,
	objects,
	visualExtentRegistries,
	dispatch,
}: InitialViewOpenOptions): void => {
	// Every framing declaration already answered, keyed by content
	// (stringifyFramingIntent). Bounded by the distinct declarations this canvas
	// has seen, so plain strings need no weak holding.
	const answeredFramingsRef = useRef<Set<string>>(new Set());

	useLayoutEffect(() => {
		if (enteredCanvas !== null) {
			return;
		}
		const open = view?.open;
		if (view === undefined || open === undefined) {
			return;
		}
		const framingKey = stringifyFramingIntent(view, open);
		if (answeredFramingsRef.current.has(framingKey)) {
			return;
		}
		const container = containerRef.current;
		if (!container) {
			return;
		}
		const { width, height } = container.getBoundingClientRect();
		if (width <= 0 || height <= 0) {
			return;
		}

		// Marked done even when there is nothing to fit (an empty document, a
		// degenerate extent): the declaration was read and answered with "keep the
		// default camera", and re-reading it on every later resize would turn a
		// document's intent into a standing override.
		answeredFramingsRef.current.add(framingKey);

		const bounds = calcContentBounds(objects, visualExtentRegistries);
		if (!bounds) {
			return;
		}
		const camera = calcInitialCameraFromView(
			bounds,
			view.padding,
			open,
			{ width, height },
			OUTSIDE_ZOOM_RANGE,
		);
		if (!camera) {
			return;
		}
		dispatch({
			type: "SET_VIEWPORT",
			viewport: { width, height, ...camera },
		});
		// viewportSize is a re-run trigger, not an input; see its option doc.
	}, [
		view,
		enteredCanvas,
		containerRef,
		viewportSize,
		objects,
		visualExtentRegistries,
		dispatch,
	]);
};
