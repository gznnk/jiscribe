import type { CanvasDoc } from "@jiscribe/doc";
import {
	memo,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import type { CanvasGestureHandling } from "./CanvasGestureHandling";
import { CanvasProviders } from "./CanvasProviders";
import {
	CanvasBody,
	CanvasRoot,
	Container,
	ScrollSyncedOverlay,
	Viewport,
	ViewportOverlay,
	ZoomScaledOverlay,
} from "./CanvasStyled";
import type {
	Camera,
	CanvasControllerState,
	CanvasSidebarsState,
} from "./CanvasTypes";
import { isGestureOptedOut } from "./gestures/recognizer/targeting/isGestureOptedOut";
import type { CanvasHandle } from "./handles/CanvasHandle";
import { useCanvasHandle } from "./handles/useCanvasHandle";
import { useBlockBrowserZoom } from "./hooks/useBlockBrowserZoom";
import { useCanvasFocusScope } from "./hooks/useCanvasFocusScope";
import { useCanvasReducer } from "./hooks/useCanvasReducer";
import { useCanvasWheel } from "./hooks/useCanvasWheel";
import { useCanvasZoomStore } from "./hooks/useCanvasZoomStore";
import { useClipboardPaste } from "./hooks/useClipboardPaste";
import { useClipboardWrite } from "./hooks/useClipboardWrite";
import { useCloseOtherShapesPopoverOnEscape } from "./hooks/useCloseOtherShapesPopoverOnEscape";
import { resolveCommandState } from "./hooks/useCommandState";
import { useContainerResize } from "./hooks/useContainerResize";
import { useCooperativeTouchClaim } from "./hooks/useCooperativeTouchClaim";
import { useDevicePixelSnappedViewport } from "./hooks/useDevicePixelSnappedViewport";
import { useDocFonts } from "./hooks/useDocFonts";
import type { ResolveImage } from "./hooks/useDocImages";
import { useDocImages } from "./hooks/useDocImages";
import { useDragCursorLock } from "./hooks/useDragCursorLock";
import { useErrorNotification } from "./hooks/useErrorNotification";
import { useExitPreviewOnEscape } from "./hooks/useExitPreviewOnEscape";
import type { CanvasExportImagePayload } from "./hooks/useExportDialog";
import { useExportDialog } from "./hooks/useExportDialog";
import { useGestureRecognizer } from "./hooks/useGestureRecognizer";
import { useInitialViewOpen } from "./hooks/useInitialViewOpen";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useLabelBackdropStore } from "./hooks/useLabelBackdropStore";
import { useNotifySaveRequest } from "./hooks/useNotifySaveRequest";
import { useNotifySelectionChange } from "./hooks/useNotifySelectionChange";
import { useNotifySidebarsChange } from "./hooks/useNotifySidebarsChange";
import { useNotifyViewportChange } from "./hooks/useNotifyViewportChange";
import { usePanKeyHold } from "./hooks/usePanKeyHold";
import { usePropertyPanelState } from "./hooks/usePropertyPanelState";
import { usePropertyUpdaters } from "./hooks/usePropertyUpdaters";
import { useRunPendingCommand } from "./hooks/useRunPendingCommand";
import { useSelfSaveNonceTracker } from "./hooks/useSelfSaveNonceTracker";
import { useSnapshotRenderScope } from "./hooks/useSnapshotRenderScope";
import { useSyncExternalDoc } from "./hooks/useSyncExternalDoc";
import { useTextEditSession } from "./hooks/useTextEditSession";
import { useVisibleObjectIds } from "./hooks/useVisibleObjectIds";
import { createNestedCanvasContentReader } from "./hooks/utils/createNestedCanvasContentReader";
import { createCanvasRegistries, defaultCanvasRegistries } from "./registries";
import type { CanvasConfig } from "./registries";
import { useLatestRef } from "../foundation/hooks/useLatestRef";
import { resolveCanvasMessages } from "../foundation/i18n/CanvasMessages";
import type { CanvasMessages } from "../foundation/i18n/CanvasMessagesTypes";
import type { CanvasTheme } from "../foundation/theme/CanvasTheme";
import { buildThemeCssVars } from "../foundation/theme/themeCssVars";
import { darkCanvasTheme } from "../foundation/theme/themePresets";
import { CanvasView } from "../rendering/CanvasView";
import { EXPORT_FIT_PADDING } from "./hooks/utils/resolveExportOptions";
import { CanvasControlLayers } from "./ui/controls/CanvasControlLayers";
import { TextEditorLayer } from "./ui/editors/TextEditorLayer";
import { BusyIndicator } from "./ui/feedback/BusyIndicator";
import { EnteredCanvasSurroundings } from "./ui/feedback/EnteredCanvasSurroundings";
import { ErrorToast } from "./ui/feedback/ErrorToast";
import { WholeFileDrawing } from "./ui/feedback/WholeFileDrawing";
import { ContextMenu } from "./ui/menu/ContextMenu";
import { ObjectMenu } from "./ui/menu/ObjectMenu";
import type {
	OpenReferenceHandler,
	OpenReferencePayload,
} from "./ui/menu/ObjectMenu/ObjectMenuTypes";
import { PreviewExitButton } from "./ui/menu/PreviewExitButton";
import { PropertyPanel } from "./ui/menu/PropertyPanel/PropertyPanel";
import {
	StencilBar,
	StencilBarDock,
	OtherShapesPopover,
	resolveStencilBarPresets,
	type StencilBarOptions,
} from "./ui/menu/StencilBar";
import { useResolvedStencilLibrary } from "./ui/menu/StencilLibrary/hooks/useResolvedStencilLibrary";
import { StencilLibraryPanel } from "./ui/menu/StencilLibrary/StencilLibraryPanel";
import {
	DEFAULT_TOOLBAR_SECTIONS,
	Toolbar,
	ToolbarCommandStateContext,
	type ToolbarSection,
} from "./ui/menu/Toolbar";
import { isPreviewToggleInBar } from "./ui/menu/Toolbar/utils/isPreviewToggleInBar";
import { ExportDialog } from "./ui/modal/ExportDialog";
import { ShortcutHelpModal } from "./ui/modal/ShortcutHelp/ShortcutHelpModal";
import type { StencilCategory } from "./ui/objects/StencilCategory";
import { collectDocFontRequests } from "./utils/collectDocFontRequests";
import { createPlaceableStencils } from "./utils/createPlaceableStencils";
import { buildOuterDocumentTransform } from "./utils/enteredCanvas/buildOuterDocumentTransform";
import { mapViewportOutOfFrameUnclamped } from "./utils/enteredCanvas/mapViewportThroughFit";
import { resolveRenderedObjectIds } from "./utils/resolveRenderedObjectIds";
import { isDrawingPath } from "./utils/uiState/isDrawingPath";
import {
	isPreviewExitOffered,
	isPreviewing as isPreviewingState,
} from "./utils/uiState/previewState";
import {
	isFullWidthToolbarShown as isFullWidthToolbarShownState,
	isPropertyPanelShown,
	isStencilBarShown,
	isStencilLibraryPanelShown,
} from "./utils/uiState/sidebarsState";
import { resolveDocumentSurface } from "../rendering/objects/utils/resolveDocumentSurface";

type CanvasProps = {
	// ── Document ──
	/**
	 * The document to display. Must already have passed `createCanvasParser`:
	 * the canvas does not re-validate and assumes unique ids, referential
	 * integrity and acyclicity, so a broken doc can hang its traversals
	 * (docs/01-design-philosophy.md, principle 4).
	 */
	doc: CanvasDoc;
	/**
	 * Identifies the load `doc` came from — a file path, a counter bumped on every
	 * read — as long as two documents never share one. Change it when a different
	 * document goes onto a mounted canvas: the undo history is dropped, so Ctrl+Z
	 * cannot bring the previous document back under the new name. Keep it for
	 * changes to the same document (an external rewrite, the host re-sending after
	 * its own undo/redo), which stay undoable. Omitted, every incoming doc is an
	 * external edit and the history is kept.
	 */
	docLoadId?: string;
	/**
	 * Nonce of the most recent incoming sync message. When it matches a nonce
	 * handed out by `onCommit`, the doc is our own save folding back and is
	 * dropped instead of applied as an external change (see useSyncExternalDoc).
	 */
	syncNonce?: string;
	/**
	 * Called on every committable action (drag end, click, …) with the doc to
	 * persist and a save nonce the host echoes back through `syncNonce`. The doc
	 * is read-only: its object nodes are shared with other docs the canvas
	 * builds, so a write to one shows up in those too. Copy it
	 * (`structuredClone`) before editing.
	 */
	onCommit?: (doc: CanvasDoc, saveNonce: string) => void;

	// ── Read-outs ──
	/**
	 * Called when the selection changes with the selected ids in order (empty
	 * when nothing is selected). Shapes and the connector are mutually exclusive
	 * and reported through the same list.
	 *
	 * Entering a `canvas` object clears the selection, except that shapes dragged
	 * from one into another stay selected and are not reported again; the ids
	 * reported inside are those of its own document; leaving selects the object, or
	 * nothing where the user did not choose to leave (preview, `viewOnly`, an undo
	 * or an incoming doc that dropped the object).
	 */
	onSelectionChange?: (selectedIds: string[]) => void;
	/**
	 * Called when the camera changes — on gestures, on
	 * `ref.current.viewport.setViewport`, and when the canvas pans to show what
	 * an edit put off screen (an undo or redo, a picked part, the copies of a
	 * Duplicate or a repeated Paste); not on container resize. Read-only:
	 * persist or mirror it, but do not feed it back into `initialConfig.viewport`
	 * or drive the view from it; the canvas owns the live camera and programmatic
	 * moves go through `ref.current.viewport`.
	 *
	 * Always the file's own camera: nothing is reported while the user is inside a
	 * `canvas` object, and leaving it reports the camera they come back to if it
	 * differs from the last one reported.
	 */
	onViewportChange?: (viewport: Camera) => void;
	/**
	 * Called when the chrome expands or collapses, or either sidebar opens,
	 * closes, or has a section collapsed, with the form, both edges and every
	 * panel's state each time. The shape library's sections fold in the stencil
	 * bar's Other shapes popover too, sharing the sidebar's state, so a
	 * fold there is reported (and restored) as the `stencilLibrary` panel's.
	 * Read-only on the same terms as `onViewportChange`: persist it and hand it
	 * back through `initialConfig.sidebars` at the next mount, but do not drive
	 * the chrome from it — it is the user's, and there is no controlled prop.
	 */
	onSidebarsChange?: (sidebars: CanvasSidebarsState) => void;

	// ── Delegated to the host ──
	/**
	 * When provided, Ctrl+Z goes here instead of the internal undo stack (a
	 * VSCode host forwards it to the editor), except while a polyline or polygon
	 * is being placed vertex by vertex, when it takes back the last vertex
	 * instead (the `removeLastPathPoint` command; a canvas whose
	 * `initialConfig.commands` leaves that out sends it here throughout).
	 */
	onUndo?: () => void;
	/** When provided, Ctrl+Shift+Z / Ctrl+Y goes here instead of the internal redo stack. */
	onRedo?: () => void;
	/**
	 * When provided, the export dialog delivers the image here instead of
	 * triggering a browser download (a host that owns file saving, such as the
	 * VSCode extension writing into the workspace).
	 */
	onExportImage?: (payload: CanvasExportImagePayload) => void;
	/**
	 * Called when "open reference" is pressed for an object carrying
	 * `meta.reference`, from the ObjectMenu or the property sidebar's Meta
	 * section. Omit it and neither offers the button. The reference is passed
	 * through untouched: the canvas neither resolves nor validates it.
	 */
	onOpenReference?: (payload: OpenReferencePayload) => void;
	/**
	 * Reads the bytes of the file an `image` object names, its `src` passed
	 * through untouched. Omit it and every image draws as a placeholder; a
	 * rejected promise, or bytes the browser cannot decode as an image, draws
	 * the placeholder for that one file. Resolutions are
	 * kept per `src` and the function is read through a ref, so a new function
	 * each render costs nothing and discards nothing: to fetch a `src` again,
	 * change the `src`.
	 */
	resolveImage?: ResolveImage;

	// ── Appearance & localization (live) ──
	/**
	 * Theme (default `darkCanvasTheme`). Appearance tokens reach styles as
	 * `--jiscribe-*` CSS custom properties on the canvas root; handle dimensions
	 * and the default font are distributed via context. A VSCode host passes
	 * tokens holding `var(--vscode-...)` values to follow the editor theme.
	 */
	theme?: CanvasTheme;
	/**
	 * Background grid. Omit for no grid, `{ show: true }` to display it. Its line
	 * color is not a setting: it is derived from the effective surface (theme
	 * background, or the doc's `background`) so it stays readable on any color.
	 * An inline object literal defeats `<Canvas>`'s memo; `useMemo` it.
	 */
	grid?: {
		/**
		 * Whether to render the grid (default `false`). A viewing aid only: it is
		 * never part of an exported image.
		 */
		show?: boolean;
		/**
		 * Base spacing in world units (default `25`). Bold lines fall every 4× this
		 * value and the multi-level grid adapts to zoom. Ignored while hidden.
		 */
		size?: number;
	};
	/**
	 * Active locale (default `"en"`). Selects the built-in dictionary (en / ja)
	 * and each command's own label dictionary, and is exposed to plugins via
	 * `useCanvasLocale` so they can resolve theirs. Resolution is exact →
	 * language subtag (`"ja-JP"` → `"ja"`) → `"en"`, per dictionary, so a plugin
	 * that ships no `ja` falls back to its own English rather than dragging the
	 * canvas back to English.
	 */
	locale?: string;
	/**
	 * Partial overrides on top of the locale-resolved dictionary (tooltips,
	 * menus, toasts). Tweaks individual strings; `locale` picks the language.
	 * They outrank a contributed command's own label as well as the built-ins,
	 * named by command id under `commandLabels`.
	 */
	messages?: Partial<CanvasMessages>;

	// ── Chrome ──
	/**
	 * Toolbar visibility and composition. An inline object literal defeats
	 * `<Canvas>`'s memo; `useMemo` it.
	 */
	toolbar?: {
		/**
		 * Whether to render the toolbar (default `true`). `false` removes the whole
		 * bar — zoom controls, the help button, the sidebar controls, the preview
		 * toggle and any host `slot` items — and the canvas area takes the full
		 * height. Keyboard
		 * shortcuts still work (`?` opens the shortcut help, rendered outside the
		 * bar). The stencil bar is separate (`stencilBar.show`); with both
		 * hidden nothing is left to start drawing a new shape from, which suits
		 * read-mostly hosts (previews, embedded viewers).
		 */
		show?: boolean;
		/**
		 * Replaces the whole bar: sections of pinned presets, category flyouts,
		 * command buttons, the zoom group, the sidebar toggles, dividers and host
		 * UI slots (see {@link ToolbarSection}). Omit for
		 * {@link DEFAULT_TOOLBAR_SECTIONS}: undo / redo, the view controls, shortcut help,
		 * the toggles for each sidebar and the switch for both, and no preset — the
		 * presets are the stencil bar's (`stencilBar`). A host can reuse those
		 * sections one by one (`DEFAULT_TOOLBAR_HISTORY_SECTION` /
		 * `DEFAULT_TOOLBAR_VIEW_SECTION` / `DEFAULT_TOOLBAR_HELP_SECTION` /
		 * `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION` /
		 * `DEFAULT_TOOLBAR_SIDEBARS_SECTION`) rather than restating them; host UI
		 * packed against the end belongs before the sidebar controls, which are
		 * meant to keep the far right. A host pinning presets here as well hides
		 * the stencil bar, or each preset shows twice.
		 *
		 * While the chrome is expanded (see `CanvasSidebarsState.isExpanded`) the
		 * sections make one full-width bar above the canvas, whether or not a
		 * sidebar is open; while it is collapsed, two pills floating over its top
		 * corners, which the canvas then fills to the top. Each section goes on
		 * the same side as on the full bar unless its `collapsedAlign` says
		 * otherwise, `"hidden"` hiding it. In the preview the `previewToggle`
		 * item enters, the bar is not drawn; while the sections hold that item,
		 * an exit is drawn in its place (see PreviewExitButton).
		 */
		sections?: ToolbarSection[];
	};
	/**
	 * The stencil bar: a floating column of buttons over the canvas's left
	 * edge, centred top to bottom in the room below the top bar's corner pills
	 * and scrolling when that room is shorter, holding pinned presets (click to
	 * arm or place, drag to place, as on the top bar) and an "Other shapes"
	 * button that opens a popover to the right of the bar, as tall as that room,
	 * listing every shape in the shape library (`stencilLibrary`), with the
	 * sidebar's search and sections. It covers the canvas rather than shrinking
	 * it. It shows while the chrome is collapsed and is hidden while it is
	 * expanded (see `CanvasSidebarsState.isExpanded`), open sidebars or not, the
	 * shape library then holding the shapes, and in preview. Omit for the default, shown with
	 * `DEFAULT_STENCIL_BAR_PRESET_IDS`; see {@link StencilBarOptions}. An
	 * inline object literal defeats `<Canvas>`'s memo; `useMemo` it.
	 */
	stencilBar?: StencilBarOptions;
	/**
	 * The shape library sidebar. Omit for the default library: one section,
	 * headed by `messages.stencilLibraryAllShapes`, listing the first few
	 * dozen registered presets in registration order and reaching every other
	 * one through the sidebar's search. Whichever library it is, a preset of a
	 * type holding a document is left out while the person is inside a `canvas`
	 * object.
	 */
	stencilLibrary?: {
		/**
		 * Sections in display order. Each section lists its presets by id; an id
		 * naming no registered preset is skipped and a section left empty is
		 * dropped; an empty or wholly unresolved list draws an empty sidebar.
		 * Two sections sharing an `id`, or one section naming the same preset id
		 * twice, throws rather than rendering a section or an item that cannot be
		 * told from its twin.
		 */
		sections: StencilCategory[];
	};

	// ── Interaction with the host page ──
	/**
	 * Focus the canvas on mount so keyboard shortcuts work immediately (default
	 * `true`). Shortcuts are scoped to the focused canvas; set `false` when
	 * embedding several canvases, or when the host manages focus, so mounting
	 * does not steal it.
	 */
	autoFocus?: boolean;
	/**
	 * How the canvas shares gestures with the page embedding it
	 * ({@link CanvasGestureHandling}), default `"greedy"`. `"cooperative"` is for a
	 * canvas inside a scrolling document: the wheel and a one-finger background
	 * drag move the page past it, a one-finger drag on a shape still drags the
	 * shape, and the view pans with two fingers. Zooming (Ctrl+wheel, pinch, the
	 * toolbar) works under either value. Live, so a host can hand the canvas the
	 * gestures on an explicit opt-in (a click, an "interact" button).
	 */
	gestureHandling?: CanvasGestureHandling;
	/**
	 * Forces the view-only preview (default `false`): a drag pans, the wheel,
	 * pinch and zoom commands zoom, and nothing is edited, selected or opened.
	 * No chrome is drawn, not even the exit the preview entered from the
	 * toolbar's toggle shows, and `togglePreview` is refused while it is set,
	 * so only the host can end it. Live: turning it on mid-drag cancels the
	 * drag and commits an open text edit; turning it off returns to editing,
	 * without restoring a preview the user had toggled before. Not persisted (`onSidebarsChange`
	 * does not report it).
	 */
	viewOnly?: boolean;

	// ── Mount-time setup ──
	/**
	 * Per-canvas configuration read **once at mount** ({@link CanvasConfig}): the
	 * capability set (object types, commands, plugins) plus the initial camera
	 * (`viewport`), how far it may be scrolled (`scrollBounds`), and how the two
	 * sidebars start out (`sidebars`, the counterpart of `onSidebarsChange`).
	 * Omit for the full default set. Later changes are ignored; to reconfigure,
	 * remount with a new React `key`.
	 *
	 * `viewport` and `scrollBounds` outrank the document's own `view.open` /
	 * `view.scroll`, so pass them only when the host genuinely knows better (a
	 * restored session, a deep link) and leave them out otherwise. `sidebars`
	 * competes with nothing: no document declares the editor chrome.
	 *
	 * When `objectTypes` is restricted, an object of a type left out is held as
	 * an opaque object: kept in place and written back on save, but not drawn
	 * (see `canvasToState`).
	 */
	initialConfig?: CanvasConfig;
	/**
	 * Receives the imperative handle ({@link CanvasHandle}), grouped by
	 * subsystem: `viewport` to move pan/zoom, `selection` to select objects,
	 * `export` to get the exported image, and `measure` / `history` /
	 * `interaction` to read back how the canvas drew what it was given.
	 */
	ref?: React.Ref<CanvasHandle>;
};

/**
 * Whether a pointer move with no button held reaches the reducer as a hover:
 * only while a path is being drawn, whose rubber band is the one thing a hover
 * moves (handlePathDrawGesture).
 */
const shouldEmitHover = (state: CanvasControllerState): boolean =>
	isDrawingPath(state);

const CanvasComponent = ({
	doc,
	docLoadId,
	syncNonce,
	onCommit,
	onSelectionChange,
	onViewportChange,
	onSidebarsChange,
	onUndo,
	onRedo,
	onExportImage,
	onOpenReference,
	resolveImage,
	theme = darkCanvasTheme,
	grid,
	locale = "en",
	messages,
	toolbar,
	stencilBar,
	stencilLibrary,
	autoFocus = true,
	gestureHandling = "greedy",
	viewOnly = false,
	initialConfig,
	ref,
}: CanvasProps) => {
	const mergedMessages = useMemo(
		() => resolveCanvasMessages(locale, messages),
		[locale, messages],
	);

	const themeCssVars = useMemo(
		() => buildThemeCssVars(theme.tokens),
		[theme.tokens],
	);

	// rootRef spans toolbar + canvas area and carries pointer capture; canvasRef
	// is the canvas area alone, which keeps edge scrolling aligned to the region
	// below the full-width toolbar (the collapsed toolbar's pills float inside
	// it).
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLDivElement>(null);
	const svgRef = useRef<SVGSVGElement>(null);

	// Canvas is the registries provider, so its own hooks take `registries` as an
	// argument: reading the context here yields the default, missing plugin types.
	const [registries] = useState(() =>
		initialConfig
			? createCanvasRegistries(initialConfig)
			: defaultCanvasRegistries,
	);

	// initialConfig.viewport seeds the initial viewport so the first paint is already at
	// the host's pan/zoom (see useCanvasReducer for the mount handoff).
	const [state, dispatch] = useCanvasReducer(
		doc,
		registries,
		initialConfig?.viewport,
		initialConfig?.scrollBounds,
		initialConfig?.sidebars,
		viewOnly,
	);

	// The outermost document's background is what the page is painted with. A
	// nested document of no surface of its own shows it, as its frame does from
	// outside (NestedCanvas).
	const { enteredCanvas } = state;
	const isCanvasEntered = enteredCanvas !== null;
	const pageBackground =
		enteredCanvas === null ? state.background : enteredCanvas.outer.background;
	const pageSurface = useMemo(
		() => resolveDocumentSurface(pageBackground),
		[pageBackground],
	);
	const documentSurface = useMemo(
		() =>
			enteredCanvas === null
				? pageSurface
				: resolveDocumentSurface(state.background, pageSurface),
		[enteredCanvas, state.background, pageSurface],
	);

	// The nested canvases' documents, mapped and measured with this canvas's
	// registries; read by their drawing and by the font and image enumerators.
	const [nestedCanvasContentReader] = useState(() =>
		createNestedCanvasContentReader(registries),
	);

	// Boxes derived from their content are re-measured through the reducer, the
	// one pass the slots cannot ask for; the counter covers the sites that measure
	// while they render instead (see useDocFonts).
	const { fontsNonce, isContentHidden } = useDocFonts({
		collectRequests: () =>
			collectDocFontRequests(
				state.objects,
				registries.objectTextStyleDefaults,
				nestedCanvasContentReader,
			),
		// The generation is already advanced (useDocFonts), so the re-measure is
		// not answered from a measurement cached against the fallback face.
		onFacesChanged: () => {
			dispatch({ type: "REMEASURE_TEXT" });
		},
	});

	// The files the document names, fetched once each. A shape component is
	// synchronous, so the awaiting happens here and reaches the rendering layer as
	// a lookup (see useDocImages).
	const { lookupResolvedImage, resolveImageBlob } = useDocImages(
		state.objects,
		enteredCanvas?.outer.objects ?? null,
		resolveImage,
		nestedCanvasContentReader,
	);

	// Single toast slot shared by every error source (clipboard, export).
	const { errorNotification, notifyError } = useErrorNotification();

	useClipboardWrite(state.internalClipboard, notifyError);

	const {
		pointerHandlers,
		wheelHandler,
		resetGestureState,
		processPendingGestures,
	} = useGestureRecognizer({
		dispatch,
		containerRef: rootRef,
		svgRef,
		canvasState: state,
		gestureHandling,
		shouldEmitHover,
	});

	// Shared between the save-delivery and external-sync hooks so overlapping saves that
	// fold back out of order are still recognized as self-saves (#29).
	const selfSaveNonceTracker = useSelfSaveNonceTracker();

	useNotifySelectionChange(state.selection.objectIds, onSelectionChange);

	useNotifyViewportChange(state.viewport, isCanvasEntered, onViewportChange);

	useNotifySidebarsChange(
		state.isChromeExpanded,
		state.stencilLibraryPanel,
		state.propertyPanel,
		onSidebarsChange,
	);

	useNotifySaveRequest(state, onCommit, selfSaveNonceTracker, registries);

	useSyncExternalDoc({
		canvasDoc: doc,
		syncNonce,
		docLoadId,
		canvasState: state,
		dispatch,
		resetGestureState,
		selfSaveNonceTracker,
		registries,
	});

	// The prop can flip mid-drag, so the recognizer lets go of the pointer
	// first, as for a doc sync. The mount value is already in the state. A
	// layout effect, so the chrome the flip hides is never painted for a frame.
	const isHostPreview = state.previewOwner === "host";
	useLayoutEffect(() => {
		if (viewOnly === isHostPreview) {
			return;
		}
		resetGestureState();
		dispatch({ type: "SET_HOST_VIEW_ONLY", isViewOnly: viewOnly });
	}, [viewOnly, isHostPreview, resetGestureState, dispatch]);

	// Scoped to canvasRef so wheel events outside the canvas are not captured.
	useCanvasWheel(canvasRef, wheelHandler, gestureHandling);

	// The chrome around the drawing region (toolbar, sidebars, modals) is outside
	// that scope, so a Ctrl+wheel there would zoom the browser instead.
	useBlockBrowserZoom(rootRef);

	useCloseOtherShapesPopoverOnEscape(
		rootRef,
		state.isOtherShapesPopoverOpen,
		dispatch,
	);

	useExitPreviewOnEscape(
		rootRef,
		isPreviewExitOffered(state) &&
			state.activeModal === null &&
			state.drag === null &&
			!state.isPressHeld,
		dispatch,
	);

	useDragCursorLock(rootRef, state.drag?.kind ?? null);

	// Cooperative: a touch starting on a shape stays a shape drag instead of
	// becoming a page scroll (browsers ignore touch-action on inner SVG elements).
	useCooperativeTouchClaim(rootRef, gestureHandling);

	const placeableStencils = useMemo(
		() => createPlaceableStencils(registries, isCanvasEntered),
		[registries, isCanvasEntered],
	);
	const { librarySections, resolveLibraryPreset } = useResolvedStencilLibrary(
		stencilLibrary?.sections,
		placeableStencils,
		mergedMessages,
		locale,
	);

	// The chrome's form decides the toolbar's form, the stencil bar and the
	// ObjectMenu; a sidebar is drawn only within the expanded form. Preview
	// hides all of it, drawing only its exit, without touching the form or the
	// panels, so leaving it brings back what was there. The form and both
	// panels are reducer state from the first render on (seeded from
	// `initialConfig.sidebars`), so the first measurement already sees the bar
	// and the panels a restored state mounts with.
	const { isChromeExpanded } = state;
	const isPreviewing = isPreviewingState(state);
	const isFullWidthToolbarShown = isFullWidthToolbarShownState(state);
	// Both sidebars take their width out of the viewport, and the full-width
	// toolbar its height while shown, so any of them coming or going has to
	// be re-measured before the next paint.
	useContainerResize(
		canvasRef,
		dispatch,
		`${isStencilLibraryPanelShown(state)}:${isPropertyPanelShown(state)}:${isFullWidthToolbarShown}`,
	);

	// The document's own framing intent, applied only where the host expressed
	// none: `initialConfig.viewport` is a camera the host already decided on, and
	// it outranks whatever the document would have asked for.
	useInitialViewOpen({
		view: initialConfig?.viewport === undefined ? state.view : undefined,
		enteredCanvas,
		containerRef: canvasRef,
		viewportSize: state.viewport,
		objects: state.objects,
		visualExtentRegistries: registries,
		dispatch,
	});

	useRunPendingCommand(state.pendingBusyCommandId !== null, dispatch);

	const handlePaste = useClipboardPaste(
		state.internalClipboard,
		dispatch,
		registries,
		initialConfig,
	);

	// Stable so ContextMenu's memo holds.
	const contextMenuCallbacks = useMemo(
		() => ({ paste: handlePaste }),
		[handlePaste],
	);

	// Scoped to the focusable canvas root, so with several Canvases on a page only the
	// focused one handles shortcuts.
	useKeyboardShortcuts({
		containerRef: rootRef,
		canvasState: state,
		dispatch,
		callbacks: { undo: onUndo, redo: onRedo, paste: handlePaste },
		processPendingGestures,
		registries,
	});

	// After useKeyboardShortcuts, so a command bound to Space outranks the pan
	// (see usePanKeyHold).
	usePanKeyHold(rootRef, gestureHandling, dispatch, processPendingGestures);

	// Initial focus plus reclaiming it when it silently falls to body because the focused
	// element unmounted.
	useCanvasFocusScope(rootRef, autoFocus);

	const {
		handleStyleIntent,
		handleTransformUpdate,
		handleDocumentUpdate,
		handleMetaUpdate,
	} = usePropertyUpdaters(dispatch);

	// The host callback is read through a ref, so passing a new function each
	// render does not defeat the memo of ObjectMenu or PropertyPanel. Only adding
	// or removing the prop changes the identity, which is also what decides
	// whether the button shows.
	const onOpenReferenceRef = useLatestRef(onOpenReference);
	const hasOpenReferenceHandler = onOpenReference !== undefined;
	const handleOpenReference = useMemo<OpenReferenceHandler | undefined>(
		() =>
			hasOpenReferenceHandler
				? (payload) => onOpenReferenceRef.current?.(payload)
				: undefined,
		[hasOpenReferenceHandler, onOpenReferenceRef],
	);

	// Shared by every modal: only one can be open, so closing needs no kind.
	const closeModal = useCallback(() => {
		dispatch({ type: "CLOSE_MODAL" });
	}, [dispatch]);

	const handleContextMenu = useCallback(
		(e: React.MouseEvent<HTMLDivElement>) => {
			// data-gesture="none" elements (e.g. the text-editing surface) keep the
			// browser's native context menu.
			if (isGestureOptedOut(e.target)) {
				return;
			}
			e.preventDefault();
		},
		[],
	);

	const {
		draftObjects,
		textEditObjectId,
		editingTextSlotId,
		menuCanvasState,
		editorHandlers,
	} = useTextEditSession({ canvasState: state, dispatch, registries });

	// The sidebar stays on screen through every pan and drag, unlike the ObjectMenu,
	// which hides itself while the view moves; so its memo is protected here instead,
	// by handing it the same state object until something it shows has changed.
	const propertyPanelState = usePropertyPanelState(menuCanvasState);

	const movePreview =
		state.drag?.kind === "move" ? state.drag.movePreview : undefined;
	const drawingPresetId =
		state.mode.kind === "draw" ? state.mode.preset.id : null;
	// Only objects intersecting the visible world rect are rendered (#212). Export clones
	// the SVG DOM, so it renders its own scope in place of that for the snapshot.
	const culledObjectIds = useVisibleObjectIds(
		state.objects,
		state.rootIds,
		state.viewport,
		textEditObjectId,
		registries,
		movePreview,
	);
	// Read by the text overlays, which stop drawing text too small to read; a
	// snapshot lifts that for as long as it clones the SVG.
	const canvasZoomStore = useCanvasZoomStore(state.viewport.zoom);
	const {
		snapshotRenderScope,
		wholeFileSnapshot,
		wholeFileSvgRef,
		withSnapshotRenderScope,
	} = useSnapshotRenderScope(svgRef, canvasZoomStore);
	const renderedObjectIds = resolveRenderedObjectIds(
		snapshotRenderScope,
		culledObjectIds,
	);
	// Worked out from what is drawn, the edited text's draft included, so a
	// caption growing as it is typed is judged by where its center now is.
	const labelBackdropStore = useLabelBackdropStore({
		objects: draftObjects,
		textEditObjectId,
		rootIds: state.rootIds,
		fontsNonce,
		snapshotRenderScope,
		drag: state.drag,
		movePreview,
		visibleIds: culledObjectIds,
		registries,
	});

	const canvasHandle = useCanvasHandle({
		dispatch,
		canvasState: state,
		registries,
		svgRef,
		withSnapshotRenderScope,
		resolveImageBlob,
	});
	const handleExportSubmit = useExportDialog({
		svgRef,
		canvasState: state,
		registries,
		onExportImage,
		dispatch,
		notifyError,
		withSnapshotRenderScope,
		resolveImageBlob,
	});

	useImperativeHandle(ref, () => canvasHandle, [canvasHandle]);

	// Every layer that positions itself from the camera takes this one (see
	// useDevicePixelSnappedViewport).
	const drawnViewport = useDevicePixelSnappedViewport(state.viewport);
	const { minX, minY, zoom } = drawnViewport;

	// The outer document's own space while inside a canvas object: the part of it
	// on screen, and how it is drawn around the document being edited.
	const enteredFit = enteredCanvas?.fit;
	const outerSpace = useMemo(
		() =>
			enteredFit === undefined
				? undefined
				: {
						viewport: mapViewportOutOfFrameUnclamped(drawnViewport, enteredFit),
						transform: buildOuterDocumentTransform(enteredFit),
					},
		[drawnViewport, enteredFit],
	);

	const toolbarSections = toolbar?.sections ?? DEFAULT_TOOLBAR_SECTIONS;
	const hasPreviewToggleInBar = useMemo(
		() => isPreviewToggleInBar(toolbarSections, registries.command),
		[toolbarSections, registries],
	);
	const isPreviewExitShown =
		isPreviewExitOffered(state) &&
		toolbar?.show !== false &&
		hasPreviewToggleInBar;

	// The press-and-hold grabbing of a pan comes from useDragCursorLock. Space
	// held puts grab over what the viewport holds too, each element's own
	// cursor included.
	const isPanKeyGrabShown = state.isPanKeyHeld && state.drag === null;
	let viewportCursor: string | undefined;
	if (isPreviewing || isPanKeyGrabShown) {
		viewportCursor = "grab";
	} else if (drawingPresetId !== null) {
		viewportCursor = "crosshair";
	}

	// What the bar's command buttons read to draw themselves disabled. A plain
	// closure, not memoized: `state` changes on nearly every dispatch (see
	// useCommandState).
	const resolveToolbarCommandState = (commandId: string) =>
		resolveCommandState(state, registries, commandId);

	// One element for either form of the bar; where it is mounted depends on the
	// form (see the two places below). Not in preview, where the only control
	// is the exit (PreviewExitButton).
	const toolbarElement =
		toolbar?.show !== false && !isPreviewing ? (
			<ToolbarCommandStateContext value={resolveToolbarCommandState}>
				<Toolbar
					activePresetId={drawingPresetId}
					openCategoryId={state.stencilLibraryOpenCategory}
					zoom={state.viewport.zoom}
					sections={toolbarSections}
					isStencilLibraryPanelShown={isStencilLibraryPanelShown(state)}
					isPropertyPanelShown={isPropertyPanelShown(state)}
					isChromeExpanded={isChromeExpanded}
					isCanvasEntered={isCanvasEntered}
				/>
			</ToolbarCommandStateContext>
		) : null;

	// null while the host hid the bar. Memoized so StencilBar keeps its memo:
	// the canvas re-renders on nearly every dispatch.
	const stencilBarPresets = useMemo(
		() => resolveStencilBarPresets(stencilBar, placeableStencils),
		[stencilBar, placeableStencils],
	);

	return (
		<CanvasProviders
			theme={theme}
			locale={locale}
			messages={mergedMessages}
			registries={registries}
			fontsNonce={fontsNonce}
			zoomStore={canvasZoomStore}
			labelBackdropStore={labelBackdropStore}
			lookupResolvedImage={lookupResolvedImage}
			documentSurface={documentSurface}
			nestedCanvasContentReader={nestedCanvasContentReader}
			viewportElementRef={canvasRef}
		>
			<CanvasRoot
				ref={rootRef}
				gestureHandling={gestureHandling}
				tabIndex={0}
				style={themeCssVars}
				onContextMenu={handleContextMenu}
				{...pointerHandlers}
			>
				{/* Expanded, the full-width bar takes its row above the body */}
				{isFullWidthToolbarShown && toolbarElement}
				<CanvasBody>
					{isStencilLibraryPanelShown(state) && (
						<StencilLibraryPanel
							sections={librarySections}
							collapsedSectionIds={
								state.stencilLibraryPanel.collapsedSectionIds
							}
							activePresetId={drawingPresetId}
							resolvePreset={resolveLibraryPreset}
						/>
					)}
					<Viewport
						data-id="canvas"
						data-kind="canvas"
						ref={canvasRef}
						cursor={viewportCursor}
						isGrabCursorForced={isPanKeyGrabShown}
					>
						<Container>
							<CanvasView
								objects={draftObjects}
								rootIds={state.rootIds}
								viewport={drawnViewport}
								svgRef={svgRef}
								isContentHidden={isContentHidden}
								textEditObjectId={textEditObjectId}
								editingTextSlotId={editingTextSlotId}
								isContentPointerInert={drawingPresetId !== null || isPreviewing}
								renderedObjectIds={renderedObjectIds}
								movePreview={movePreview}
								showGrid={grid?.show}
								gridSize={grid?.size}
								gridSpace={outerSpace}
								underlay={
									enteredCanvas !== null &&
									outerSpace !== undefined && (
										<EnteredCanvasSurroundings
											enteredCanvas={enteredCanvas}
											outerViewport={outerSpace.viewport}
											outerTransform={outerSpace.transform}
											outerSurface={pageSurface}
											background={state.background}
										/>
									)
								}
								background={pageBackground}
								surfaceColor={theme.tokens.canvasBg}
							>
								{!isPreviewing && (
									<CanvasControlLayers
										canvasState={state}
										draftObjects={draftObjects}
									/>
								)}
							</CanvasView>
							{wholeFileSnapshot !== null && (
								<WholeFileDrawing
									{...wholeFileSnapshot}
									svgRef={wholeFileSvgRef}
								/>
							)}
							{/* HTML that follows scroll and scales with zoom */}
							<ZoomScaledOverlay
								style={{
									left: -minX * zoom,
									top: -minY * zoom,
									transform: `scale(${zoom})`,
								}}
							>
								<TextEditorLayer
									mode={state.mode}
									selection={state.selection}
									objects={draftObjects}
									{...editorHandlers}
								/>
							</ZoomScaledOverlay>
							{/* HTML whose position follows zoom but whose size does not */}
							<ScrollSyncedOverlay
								style={{ left: -minX * zoom, top: -minY * zoom }}
							>
								<ObjectMenu
									canvasState={menuCanvasState}
									onStyleIntent={handleStyleIntent}
									onOpenReference={handleOpenReference}
								/>
							</ScrollSyncedOverlay>
						</Container>
						{/* When it shows: see the `stencilBar` prop. Inside the
						    viewport, so it covers the canvas rather than shrinking it;
						    before the overlay, so the context menu and the toast draw over
						    it. The popover is the bar's sibling, not its child, and
						    follows it */}
						{stencilBarPresets !== null && isStencilBarShown(state) && (
							<StencilBarDock>
								<StencilBar
									presets={stencilBarPresets}
									activePresetId={drawingPresetId}
									isOtherShapesPopoverOpen={state.isOtherShapesPopoverOpen}
								/>
								{state.isOtherShapesPopoverOpen && (
									<OtherShapesPopover
										sections={librarySections}
										collapsedSectionIds={
											state.stencilLibraryPanel.collapsedSectionIds
										}
										activePresetId={drawingPresetId}
										resolvePreset={resolveLibraryPreset}
									/>
								)}
							</StencilBarDock>
						)}
						{/* Collapsed, the bar's two pills float over the top corners,
						    and in preview the exit over the top-right one's place;
						    placed here for the same reasons as the stencil bar */}
						{!isFullWidthToolbarShown && toolbarElement}
						{isPreviewExitShown && <PreviewExitButton />}
						<ViewportOverlay>
							<BusyIndicator
								busyLabel={
									state.pendingBusyCommandId === null
										? null
										: (registries.command.get(state.pendingBusyCommandId)
												?.busyLabel ?? null)
								}
								isFullWidthToolbarShown={isFullWidthToolbarShown}
							/>
							<ErrorToast notification={errorNotification} />
							<ContextMenu
								position={state.contextMenuPosition}
								canvasState={state}
								callbacks={contextMenuCallbacks}
							/>
						</ViewportOverlay>
					</Viewport>
					{isPropertyPanelShown(state) && (
						<PropertyPanel
							canvasState={propertyPanelState}
							onStyleIntent={handleStyleIntent}
							onTransformUpdate={handleTransformUpdate}
							onDocumentUpdate={handleDocumentUpdate}
							onMetaUpdate={handleMetaUpdate}
							onOpenReference={handleOpenReference}
						/>
					)}
				</CanvasBody>
				{/* Every modal is rendered here, as a sibling of the toolbar/body row, so
				    its backdrop covers the whole canvas including both bars */}
				{state.activeModal === "export" && (
					<ExportDialog
						defaultMargin={EXPORT_FIT_PADDING}
						canExportSelection={state.selection.objectIds.length > 0}
						onClose={closeModal}
						onSubmit={handleExportSubmit}
					/>
				)}
				{state.activeModal === "shortcutHelp" && (
					<ShortcutHelpModal onClose={closeModal} />
				)}
			</CanvasRoot>
		</CanvasProviders>
	);
};
export const Canvas = memo(CanvasComponent);
