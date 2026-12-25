import { memo, useCallback, useImperativeHandle, useMemo, useRef } from "react";
import type { Dispatch, Ref } from "react";

import type { CanvasProps } from "./CanvasProps";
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
import type { CanvasControllerState } from "./CanvasTypes";
import { isGestureOptedOut } from "./gestures/recognizer/targeting/isGestureOptedOut";
import { isLinkTarget } from "./gestures/recognizer/targeting/isLinkTarget";
import type { CanvasHandle } from "./handles/CanvasHandle";
import { useCanvasHandle } from "./handles/useCanvasHandle";
import { useBlockBrowserZoom } from "./hooks/useBlockBrowserZoom";
import type { NotifyError } from "./hooks/useCanvasNotices";
import { useCanvasWheel } from "./hooks/useCanvasWheel";
import { useCanvasZoomStore } from "./hooks/useCanvasZoomStore";
import { useClipboardPaste } from "./hooks/useClipboardPaste";
import { useCloseOtherShapesPopoverOnEscape } from "./hooks/useCloseOtherShapesPopoverOnEscape";
import { resolveCommandState } from "./hooks/useCommandState";
import { useContainerResize } from "./hooks/useContainerResize";
import { useCooperativeTouchClaim } from "./hooks/useCooperativeTouchClaim";
import { useDevicePixelSnappedViewport } from "./hooks/useDevicePixelSnappedViewport";
import { useDragCursorLock } from "./hooks/useDragCursorLock";
import { useDrawFailureNotice } from "./hooks/useDrawFailureNotice";
import { useDrawnState } from "./hooks/useDrawnState";
import { useExitPreviewOnEscape } from "./hooks/useExitPreviewOnEscape";
import { useExportDialog } from "./hooks/useExportDialog";
import { useGestureRecognizer } from "./hooks/useGestureRecognizer";
import { useInitialViewOpen } from "./hooks/useInitialViewOpen";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useLabelBackdropStore } from "./hooks/useLabelBackdropStore";
import { useLinkPressGuard } from "./hooks/useLinkPressGuard";
import { usePanKeyHold } from "./hooks/usePanKeyHold";
import { usePropertyPanelState } from "./hooks/usePropertyPanelState";
import { usePropertyUpdaters } from "./hooks/usePropertyUpdaters";
import { useRunPendingCommand } from "./hooks/useRunPendingCommand";
import { useSnapshotRenderScope } from "./hooks/useSnapshotRenderScope";
import { useTextEditSession } from "./hooks/useTextEditSession";
import { useVisibleObjectIds } from "./hooks/useVisibleObjectIds";
import type { NoticeEntry, NoticesAction } from "./notices/noticesReducer";
import type { CanvasAction } from "./reducer/CanvasActions";
import { useLatestRef } from "../foundation/hooks/useLatestRef";
import type { CanvasMessages } from "../foundation/i18n/CanvasMessagesTypes";
import { buildThemeCssVars } from "../foundation/theme/themeCssVars";
import { CanvasView } from "../rendering/CanvasView";
import { EXPORT_FIT_PADDING } from "./hooks/utils/resolveExportOptions";
import type { CanvasRegistries } from "./registries";
import type { ResolveImageBlob } from "../rendering/export";
import { CanvasControlLayers } from "./ui/controls/CanvasControlLayers";
import { TextEditorLayer } from "./ui/editors/TextEditorLayer";
import { BusyIndicator } from "./ui/feedback/BusyIndicator";
import { NoticeStack } from "./ui/feedback/NoticeStack";
import { CloseCanvasButton } from "./ui/menu/CloseCanvasButton";
import { ContextMenu } from "./ui/menu/ContextMenu";
import { ObjectMenu } from "./ui/menu/ObjectMenu";
import type { NestedCanvasContentReader } from "../rendering/objects/NestedCanvasContentReaderContext";
import type { ResolvedImageLookup } from "../rendering/objects/ResolvedImagesContext";
import type { OpenReferenceHandler } from "./ui/menu/ObjectMenu/ObjectMenuTypes";
import { PreviewExitButton } from "./ui/menu/PreviewExitButton";
import { PropertyPanel } from "./ui/menu/PropertyPanel/PropertyPanel";
import {
	StencilBar,
	StencilBarDock,
	OtherShapesPopover,
	resolveStencilBarPresets,
} from "./ui/menu/StencilBar";
import { useResolvedStencilLibrary } from "./ui/menu/StencilLibrary/hooks/useResolvedStencilLibrary";
import { StencilLibraryPanel } from "./ui/menu/StencilLibrary/StencilLibraryPanel";
import {
	DEFAULT_TOOLBAR_SECTIONS,
	Toolbar,
	ToolbarCommandStateContext,
} from "./ui/menu/Toolbar";
import { isPreviewToggleInBar } from "./ui/menu/Toolbar/utils/isPreviewToggleInBar";
import { ExportDialog } from "./ui/modal/ExportDialog";
import { CommandShortcutHelp } from "./ui/modal/ShortcutHelp/CommandShortcutHelp";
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

/** The props the host gave `<Canvas>`, its defaults filled in, that one screen reads as they are. */
type CanvasScreenHostProps = Pick<
	CanvasProps,
	| "onUndo"
	| "onRedo"
	| "onExportImage"
	| "onOpenReference"
	| "grid"
	| "toolbar"
	| "stencilBar"
	| "stencilLibrary"
	| "initialConfig"
> &
	Required<Pick<CanvasProps, "theme" | "locale" | "gestureHandling">>;

type CanvasScreenProps = CanvasScreenHostProps & {
	/** The state of the document on this screen, owned by `CanvasFile`. */
	state: CanvasControllerState;
	/** Stable for the screen's lifetime; its actions reach `state` alone. */
	dispatch: Dispatch<CanvasAction>;
	/**
	 * Id of the `canvas` object whose document this is, opened over the file's own
	 * screen; null for the file's own document. Fixed for the screen's lifetime.
	 */
	openCanvasId: string | null;
	/**
	 * Whether a canvas object is opened over this screen. It stays mounted and laid
	 * out, so nothing is loaded again on coming back and the whole file can still be
	 * exported, but takes no input.
	 */
	isHidden: boolean;
	/**
	 * The background the document's frame lies on, showing where the document has none
	 * of its own; undefined on the file's own document, and where that has none.
	 */
	backgroundBelow: string | undefined;
	/** Fixed for the screen's lifetime (see `CanvasProps.initialConfig`). */
	registries: CanvasRegistries;
	/** The dictionary `CanvasProps.locale` and `CanvasProps.messages` resolve to. */
	messages: CanvasMessages;
	/** The reader handed to the nested canvases' drawing. */
	nestedCanvasContentReader: NestedCanvasContentReader;
	/** The counter from `useDocFonts`. */
	fontsNonce: number;
	/** Whether the objects are kept unpainted while their fonts load (see `useDocFonts`). */
	isContentHidden: boolean;
	/** The lookup from `useDocImages`. */
	lookupResolvedImage: ResolvedImageLookup;
	/** The bytes an exported image carries, from `useDocImages`. */
	resolveImageBlob: ResolveImageBlob;
	/** The canvas's notices, from `useCanvasNotices`. */
	noticeEntries: readonly NoticeEntry[];
	/** The dispatch of those notices; referentially stable. */
	dispatchNotices: Dispatch<NoticesAction>;
	/** Shows an error as one of them. */
	notifyError: NotifyError;
	ref?: Ref<CanvasScreenHandle>;
};

/** What `CanvasFile` reaches in a screen it mounted. */
export type CanvasScreenHandle = {
	/** The imperative handle on this screen's document; stable for the screen's lifetime. */
	canvasHandle: CanvasHandle;
	/** The screen's focusable root, which its keyboard shortcuts are scoped to. */
	readRootElement: () => HTMLElement | null;
	/** Makes the recognizer let go of the pointer; called ahead of an action that swaps what is being dragged. */
	resetGestureState: () => void;
};

/**
 * Whether a pointer move with no button held reaches the reducer as a hover:
 * only while a path is being drawn, whose rubber band is the one thing a hover
 * moves (handlePathDrawGesture).
 */
const shouldEmitHover = (state: CanvasControllerState): boolean =>
	isDrawingPath(state);

const CanvasScreenComponent = ({
	state,
	dispatch,
	openCanvasId,
	isHidden,
	backgroundBelow,
	registries,
	messages,
	nestedCanvasContentReader,
	fontsNonce,
	isContentHidden,
	lookupResolvedImage,
	resolveImageBlob,
	noticeEntries,
	dispatchNotices,
	notifyError,
	onUndo,
	onRedo,
	onExportImage,
	onOpenReference,
	theme,
	grid,
	locale,
	toolbar,
	stencilBar,
	stencilLibrary,
	gestureHandling,
	initialConfig,
	ref,
}: CanvasScreenProps) => {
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

	// The svg paints one color, so what a background of the opened document's own lies
	// on is painted by the two elements around it: the background below on the nearer
	// one, the theme's color on the other. Both as `background-color`, since a
	// document's background is any string and nothing but a color passes there: an
	// image in it would be fetched.
	const isBackgroundBelowPainted =
		state.background !== undefined && backgroundBelow !== undefined;
	const containerStyle = useMemo(
		() =>
			isBackgroundBelowPainted
				? { backgroundColor: backgroundBelow }
				: undefined,
		[isBackgroundBelowPainted, backgroundBelow],
	);

	const documentSurface = useMemo(
		() =>
			resolveDocumentSurface(
				state.background,
				resolveDocumentSurface(backgroundBelow),
			),
		[state.background, backgroundBelow],
	);

	const {
		pointerHandlers,
		wheelHandler,
		resetGestureState,
		processPendingGestures,
		isLatestPressDrag,
		cancelPress,
	} = useGestureRecognizer({
		dispatch,
		containerRef: rootRef,
		svgRef,
		canvasState: state,
		gestureHandling,
		shouldEmitHover,
	});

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

	useLinkPressGuard(rootRef, processPendingGestures, isLatestPressDrag);

	const { librarySections, resolveLibraryPreset } = useResolvedStencilLibrary(
		stencilLibrary?.sections,
		registries,
		messages,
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
	// it outranks whatever the document would have asked for. An opened canvas is
	// framed already, as it is opened (calcOpeningViewport).
	useInitialViewOpen({
		view:
			initialConfig?.viewport === undefined && openCanvasId === null
				? state.view
				: undefined,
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

	const closeObjectMenuSection = useCallback(() => {
		dispatch({ type: "CLOSE_OBJECT_MENU_SECTION" });
	}, [dispatch]);

	const handleLinkFieldFocus = useCallback(() => {
		dispatch({ type: "LINK_FIELD_FOCUSED" });
	}, [dispatch]);

	const handleContextMenu = useCallback(
		(e: React.MouseEvent<HTMLDivElement>) => {
			// data-gesture="none" elements (e.g. the text-editing surface) keep the
			// browser's native context menu.
			if (isGestureOptedOut(e.target)) {
				return;
			}
			// So does a link, for its "open in new tab" and "copy link", unless the
			// event ends a drag: Windows sends it on the release of a right-button pan.
			if (isLinkTarget(e.target)) {
				processPendingGestures();
				if (!isLatestPressDrag()) {
					cancelPress();
					return;
				}
			}
			e.preventDefault();
		},
		[processPendingGestures, isLatestPressDrag, cancelPress],
	);

	// Read by the text overlays, which stop drawing text too small to read; a
	// snapshot lifts that for as long as it clones the SVG.
	const canvasZoomStore = useCanvasZoomStore(state.viewport.zoom);
	const { snapshotRenderScope, withSnapshotRenderScope } =
		useSnapshotRenderScope(canvasZoomStore);
	// From here on, the objects, what lies over them and the property panel read this
	// one. The rest of the chrome, everything that acts on the canvas and the svg's own
	// camera, which the viewport handle converts points through, read `state`.
	const drawnState = useDrawnState(
		state,
		isHidden && snapshotRenderScope === null,
	);

	const {
		draftObjects,
		textEditObjectId,
		editingTextSlotId,
		menuCanvasState,
		editorHandlers,
	} = useTextEditSession({ canvasState: drawnState, dispatch, registries });

	// The sidebar stays on screen through every pan and drag, unlike the ObjectMenu,
	// which hides itself while the view moves; so its memo is protected here instead,
	// by handing it the same state object until something it shows has changed.
	const propertyPanelState = usePropertyPanelState(menuCanvasState);

	const movePreview =
		drawnState.drag?.kind === "move" ? drawnState.drag.movePreview : undefined;
	const reportDrawFailure = useDrawFailureNotice({
		objects: draftObjects,
		movePreview,
		textEditObjectId,
		isHidden,
		dispatchNotices,
	});
	const drawingPresetId =
		state.mode.kind === "draw" ? state.mode.preset.id : null;
	// Only objects intersecting the visible world rect are rendered (#212). Export clones
	// the live SVG DOM, so it renders its own scope in place of that for the snapshot.
	const culledObjectIds = useVisibleObjectIds(
		drawnState.objects,
		drawnState.rootIds,
		drawnState.viewport,
		textEditObjectId,
		registries,
		movePreview,
	);
	const renderedObjectIds = resolveRenderedObjectIds(
		snapshotRenderScope,
		culledObjectIds,
	);
	// Worked out from what is drawn, the edited text's draft included, so a
	// caption growing as it is typed is judged by where its center now is.
	const labelBackdropStore = useLabelBackdropStore({
		objects: draftObjects,
		textEditObjectId,
		rootIds: drawnState.rootIds,
		fontsNonce,
		snapshotRenderScope,
		drag: drawnState.drag,
		movePreview,
		visibleIds: culledObjectIds,
		registries,
	});

	const canvasHandle = useCanvasHandle({
		dispatch,
		dispatchNotices,
		canvasState: state,
		openCanvasId,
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

	useImperativeHandle(
		ref,
		() => ({
			canvasHandle,
			readRootElement: () => rootRef.current,
			resetGestureState,
		}),
		[canvasHandle, resetGestureState],
	);

	// Every layer that positions itself from the camera takes this one (see
	// useDevicePixelSnappedViewport).
	const drawnViewport = useDevicePixelSnappedViewport(state.viewport);
	const { minX, minY, zoom } = drawnViewport;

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
	// form (see the two places below). Not in preview, where the only controls
	// are ways out (PreviewExitButton, CloseCanvasButton).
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
					isNestedCanvas={state.isNestedCanvas}
					isScreenHidden={isHidden}
				/>
			</ToolbarCommandStateContext>
		) : null;

	// null while the host hid the bar. Memoized so StencilBar keeps its memo:
	// the canvas re-renders on nearly every dispatch.
	const stencilBarPresets = useMemo(
		() => resolveStencilBarPresets(stencilBar, registries.stencil),
		[stencilBar, registries],
	);

	return (
		<CanvasProviders
			theme={theme}
			locale={locale}
			messages={messages}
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
				isOverlaid={openCanvasId !== null}
				tabIndex={0}
				data-canvas-screen={openCanvasId === null ? "file" : "opened"}
				// Neither `visibility: hidden`, which leaves the defs both documents carry
				// under one id resolving to a hidden one and is inherited by what an export
				// clones, nor `display: none`, which leaves nothing to measure.
				inert={isHidden}
				style={isHidden ? { ...themeCssVars, opacity: 0 } : themeCssVars}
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
						isThemeColorPainted={isBackgroundBelowPainted}
					>
						<Container style={containerStyle}>
							<CanvasView
								objects={draftObjects}
								rootIds={drawnState.rootIds}
								viewport={drawnViewport}
								svgRef={svgRef}
								isContentHidden={isContentHidden}
								textEditObjectId={textEditObjectId}
								editingTextSlotId={editingTextSlotId}
								isContentPointerInert={drawingPresetId !== null || isPreviewing}
								isLinkPressable={isPreviewing}
								renderedObjectIds={renderedObjectIds}
								movePreview={movePreview}
								onDrawFailure={reportDrawFailure}
								showGrid={grid?.show}
								gridSize={grid?.size}
								background={state.background ?? backgroundBelow}
								surfaceColor={theme.tokens.canvasBg}
							>
								{!isPreviewing && (
									<CanvasControlLayers
										canvasState={drawnState}
										draftObjects={draftObjects}
									/>
								)}
							</CanvasView>
							{/* HTML that follows scroll and scales with zoom */}
							<ZoomScaledOverlay
								style={{
									left: -minX * zoom,
									top: -minY * zoom,
									transform: `scale(${zoom})`,
								}}
							>
								<TextEditorLayer
									mode={drawnState.mode}
									selection={drawnState.selection}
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
									onSectionClose={closeObjectMenuSection}
									onLinkFieldFocus={handleLinkFieldFocus}
									onOpenReference={handleOpenReference}
								/>
							</ScrollSyncedOverlay>
						</Container>
						{/* When it shows: see the `stencilBar` prop. Inside the
						    viewport, so it covers the canvas rather than shrinking it;
						    before the overlay, so the context menu and the notices draw
						    over it. The popover is the bar's sibling, not its child, and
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
						{state.isNestedCanvas && toolbar?.show === false && (
							<CloseCanvasButton />
						)}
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
							{/* The notices are the whole canvas's, and the screen in sight
							    alone shows them: each would read them out and count them
							    down */}
							{!isHidden && (
								<NoticeStack
									entries={noticeEntries}
									dispatchNotices={dispatchNotices}
								/>
							)}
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
							onLinkFieldFocus={handleLinkFieldFocus}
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
					<CommandShortcutHelp onClose={closeModal} />
				)}
			</CanvasRoot>
		</CanvasProviders>
	);
};

/**
 * One document's screen: the drawing region with the toolbar, sidebars, menus
 * and modals around it, and everything that takes the pointer and the keyboard
 * on them. It holds no document of its own; the state, and what outlives a
 * screen (saving, syncing, the loaded fonts and images), belong to `CanvasFile`.
 */
export const CanvasScreen = memo(CanvasScreenComponent);
