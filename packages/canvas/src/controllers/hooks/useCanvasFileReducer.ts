import type { CanvasDoc } from "@jiscribe/doc";
import { type Dispatch, useCallback, useMemo, useReducer } from "react";

import type {
	Camera,
	CanvasInitialSidebars,
	ScrollBoundsConfig,
} from "../CanvasTypes";
import { createCanvasFileReducer } from "../file/canvasFileReducer";
import type {
	CanvasFileAction,
	CanvasFileState,
	NestedCanvasStateReader,
} from "../file/CanvasFileTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createInitialControllerState } from "../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../registries/CanvasRegistries";

/** The state of one `CanvasFile` and the ways to act on it. */
export type CanvasFileStore = {
	file: CanvasFileState;
	dispatchFile: Dispatch<CanvasFileAction>;
	/** Acts on the file's own document; stable. */
	dispatchOuter: Dispatch<CanvasAction>;
	/**
	 * Acts on the canvas object opened, and only on that opening of it: its identity
	 * changes with each. Reaches nothing while none is opened.
	 */
	dispatchOpened: Dispatch<CanvasAction>;
};

/**
 * Custom hook that sets up the canvas state-management reducer, including
 * construction of the initial state, which opens on the file's own document.
 *
 * @param canvasDoc - The CanvasDoc used to build the initial state (only read at mount time)
 * @param registries - The per-canvas registry bundle. Closed over by the reducer
 *   (via `createCanvasFileReducer`) and used to build the initial state.
 * @param nestedRegistries - The bundle an opened canvas object is edited with
 *   (deriveNestedCanvasRegistries of the same one)
 * @param readNestedState - Maps the document of a canvas object being opened (see
 *   createCanvasFileReducer). Its identity is fixed for the canvas's lifetime
 * @param initialCamera - Seeds the initial viewport so the first paint lands at
 *   the host's pan/zoom instead of flashing the default (only read at mount time;
 *   later programmatic changes go through `ref.current.viewport.setViewport`).
 * @param scrollBoundsConfig - How far the view may be scrolled; omitted leaves
 *   it to whatever document is loaded (`view.scroll`). Only read at mount time —
 *   it goes into the initial state, which is what `limitViewScroll` reads it
 *   from; the document half is re-read there per scroll.
 * @param initialSidebars - How the two sidebars start out, with any key left out
 *   taking its default (closed, every section expanded). Only read at mount
 *   time — the panels belong to the user from then on, and their changes come
 *   back out through `onSidebarsChange`.
 * @param isViewOnly - Starts the canvas in the host's preview, so the first
 *   paint already has no chrome. Only read at mount time; CanvasFile follows
 *   later changes of the `viewOnly` prop with SET_HOST_VIEW_ONLY.
 */
export const useCanvasFileReducer = (
	canvasDoc: CanvasDoc,
	registries: CanvasRegistries,
	nestedRegistries: CanvasRegistries,
	readNestedState: NestedCanvasStateReader,
	initialCamera?: Camera,
	scrollBoundsConfig?: ScrollBoundsConfig,
	initialSidebars?: CanvasInitialSidebars,
	isViewOnly = false,
): CanvasFileStore => {
	const reducer = useMemo(
		() =>
			createCanvasFileReducer(registries, nestedRegistries, readNestedState),
		[registries, nestedRegistries, readNestedState],
	);
	const [file, dispatchFile] = useReducer(
		reducer,
		undefined,
		(): CanvasFileState => ({
			outer: createInitialControllerState(
				canvasDoc,
				registries,
				initialCamera,
				scrollBoundsConfig,
				initialSidebars,
				isViewOnly,
			),
			opened: null,
			openCount: 0,
			awaitedHostHistoryCount: 0,
		}),
	);
	const dispatchOuter = useCallback((action: CanvasAction) => {
		dispatchFile({ type: "OUTER", action });
	}, []);
	const openKey = file.opened?.openKey ?? null;
	const dispatchOpened = useCallback(
		(action: CanvasAction) => {
			if (openKey !== null) {
				dispatchFile({ type: "OPENED", openKey, action });
			}
		},
		[openKey],
	);
	return { file, dispatchFile, dispatchOuter, dispatchOpened };
};
