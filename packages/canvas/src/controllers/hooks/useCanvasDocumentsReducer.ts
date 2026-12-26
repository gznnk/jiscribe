import type { CanvasDoc } from "@jiscribe/doc";
import { type Dispatch, useCallback, useMemo, useReducer } from "react";

import type {
	Camera,
	CanvasInitialSidebars,
	ScrollBoundsConfig,
} from "../CanvasTypes";
import { createCanvasDocumentsReducer } from "../documents/canvasDocumentsReducer";
import type {
	CanvasDocumentsAction,
	CanvasDocumentsState,
	EmbeddedCanvasStateCache,
} from "../documents/CanvasDocumentsTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createInitialControllerState } from "../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../registries/CanvasRegistries";

/** The state of one `<Canvas>` and the ways to act on it. */
export type CanvasDocumentsStore = {
	documents: CanvasDocumentsState;
	dispatchDocuments: Dispatch<CanvasDocumentsAction>;
	/** Acts on the main document; stable. */
	dispatchMain: Dispatch<CanvasAction>;
	/**
	 * Acts on the canvas object opened, and only on that opening of it: its identity
	 * changes with each. Reaches nothing while none is opened.
	 */
	dispatchOpened: Dispatch<CanvasAction>;
};

/**
 * Custom hook that sets up the canvas state-management reducer, including
 * construction of the initial state, which opens on the main document.
 *
 * @param canvasDoc - The CanvasDoc used to build the initial state (only read at mount time)
 * @param registries - The per-canvas registry bundle. Closed over by the reducer
 *   (via `createCanvasDocumentsReducer`) and used to build the initial state.
 * @param embeddedRegistries - The bundle an opened canvas object is edited with
 *   (deriveEmbeddedCanvasRegistries of the same one)
 * @param embeddedCanvasStateCache - The embedded documents as mapped so far (see
 *   createCanvasDocumentsReducer). Its identity is fixed for the canvas's lifetime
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
 *   paint already has no chrome. Only read at mount time; Canvas follows later
 *   changes of the `viewOnly` prop with SET_HOST_VIEW_ONLY.
 */
export const useCanvasDocumentsReducer = (
	canvasDoc: CanvasDoc,
	registries: CanvasRegistries,
	embeddedRegistries: CanvasRegistries,
	embeddedCanvasStateCache: EmbeddedCanvasStateCache,
	initialCamera?: Camera,
	scrollBoundsConfig?: ScrollBoundsConfig,
	initialSidebars?: CanvasInitialSidebars,
	isViewOnly = false,
): CanvasDocumentsStore => {
	const reducer = useMemo(
		() =>
			createCanvasDocumentsReducer(
				registries,
				embeddedRegistries,
				embeddedCanvasStateCache,
			),
		[registries, embeddedRegistries, embeddedCanvasStateCache],
	);
	const [documents, dispatchDocuments] = useReducer(
		reducer,
		undefined,
		(): CanvasDocumentsState => ({
			main: createInitialControllerState(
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
	const dispatchMain = useCallback((action: CanvasAction) => {
		dispatchDocuments({ type: "MAIN", action });
	}, []);
	const openKey = documents.opened?.openKey ?? null;
	const dispatchOpened = useCallback(
		(action: CanvasAction) => {
			if (openKey !== null) {
				dispatchDocuments({ type: "OPENED", openKey, action });
			}
		},
		[openKey],
	);
	return { documents, dispatchDocuments, dispatchMain, dispatchOpened };
};
