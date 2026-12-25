import { type Dispatch, type RefObject, useMemo } from "react";

import type { CanvasHandle } from "./CanvasHandle";
import { useExportHandle } from "./useExportHandle";
import { useHistoryHandle } from "./useHistoryHandle";
import { useInteractionHandle } from "./useInteractionHandle";
import { useMeasureHandle } from "./useMeasureHandle";
import { useNoticesHandle } from "./useNoticesHandle";
import { useSelectionHandle } from "./useSelectionHandle";
import { useViewportHandle } from "./useViewportHandle";
import type { ResolveImageBlob } from "../../rendering/export";
import type { CanvasControllerState } from "../CanvasTypes";
import type { NoticesAction } from "../notices/noticesReducer";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries";
import type { SnapshotRenderScope } from "../utils/SnapshotRenderScope";

/** Everything the handle namespaces are built from, gathered from the CanvasScreen body. */
export type UseCanvasHandleParams = {
	/** The canvas reducer's dispatch; the namespaces writing to the controller state go through it */
	dispatch: Dispatch<CanvasAction>;
	/** Dispatch of the notices, which the canvas holds outside its reducer; only the notices namespace takes it */
	dispatchNotices: Dispatch<NoticesAction>;
	/** Current controller state; the namespaces read it at call time, not at render time */
	canvasState: CanvasControllerState;
	/** The canvas object whose document that is; null for the file's own document */
	openCanvasId: string | null;
	/** The canvas's registry bundle, fixed at mount */
	registries: CanvasRegistries;
	/** The live canvas `<svg>` (null until CanvasView mounts) */
	svgRef: RefObject<SVGSVGElement | null>;
	/**
	 * Runs a snapshot with its own render scope in place of viewport culling (see
	 * useSnapshotRenderScope). Only the export namespace needs it, and it is why the
	 * whole handle is built after that hook rather than beside the other
	 * state-derived hooks.
	 */
	withSnapshotRenderScope: <T>(
		renderScope: SnapshotRenderScope,
		snapshot: () => T,
	) => T;
	/** Reads the bytes an exported `<image>` carries; only the export namespace takes it */
	resolveImageBlob: ResolveImageBlob;
};

/**
 * Assembles the imperative Canvas handle from its namespaces
 * (see {@link CanvasHandle}).
 *
 * Kept beside the namespaces rather than in a component so that adding one — the
 * way `measure`, `history` and `interaction` were added — touches this directory
 * and the page's own handle (createPageHandle) alone: the type, the builder, and the
 * two assemblies. CanvasScreen only hands the result up (CanvasScreenHandle);
 * CanvasFile makes one over its screens' (createCanvasFileHandle), and Canvas the one
 * the host is given.
 *
 * @param params - See {@link UseCanvasHandleParams}
 * @returns The handle, stable for the canvas's lifetime — every namespace is
 *   built once and reads the live state when called, so a host may hold on to
 *   `ref.current` or to a single namespace off it
 */
export const useCanvasHandle = ({
	dispatch,
	dispatchNotices,
	canvasState,
	openCanvasId,
	registries,
	svgRef,
	withSnapshotRenderScope,
	resolveImageBlob,
}: UseCanvasHandleParams): CanvasHandle => {
	// The canvas stays authoritative for the live camera and selection: the host
	// reads them out and pushes changes back imperatively, with no controlled prop
	// that could fight a gesture.
	const viewport = useViewportHandle(dispatch, canvasState, registries, svgRef);
	const selection = useSelectionHandle(dispatch, canvasState);
	const exportHandle = useExportHandle(
		canvasState,
		registries,
		svgRef,
		withSnapshotRenderScope,
		resolveImageBlob,
	);
	// Read-only counterparts: what the canvas made of the document, and what the
	// user is doing to it. Only the history handle writes, and only through the
	// same commands the shortcuts use.
	const measure = useMeasureHandle(canvasState, registries);
	const history = useHistoryHandle(dispatch, canvasState, registries);
	const interaction = useInteractionHandle(canvasState, openCanvasId);
	const notices = useNoticesHandle(dispatchNotices);

	return useMemo(
		() => ({
			viewport,
			selection,
			export: exportHandle,
			measure,
			history,
			interaction,
			notices,
		}),
		[viewport, selection, exportHandle, measure, history, interaction, notices],
	);
};
