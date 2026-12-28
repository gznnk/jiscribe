import {
	memo,
	type RefObject,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import type { CanvasProps } from "./CanvasProps";
import { CanvasScreen, type CanvasScreenHandle } from "./CanvasScreen";
import { useCanvasNotices } from "./hooks/useCanvasNotices";
import { useCanvasReducer } from "./hooks/useCanvasReducer";
import { useClipboardWrite } from "./hooks/useClipboardWrite";
import { useDocFonts } from "./hooks/useDocFonts";
import { useDocImages } from "./hooks/useDocImages";
import { useNotifySaveRequest } from "./hooks/useNotifySaveRequest";
import { useNotifySelectionChange } from "./hooks/useNotifySelectionChange";
import { useNotifySidebarsChange } from "./hooks/useNotifySidebarsChange";
import { useNotifyViewportChange } from "./hooks/useNotifyViewportChange";
import { useSelfSaveNonceTracker } from "./hooks/useSelfSaveNonceTracker";
import { useSyncExternalDoc } from "./hooks/useSyncExternalDoc";
import { createEmbeddedCanvasContentReader } from "./hooks/utils/createEmbeddedCanvasContentReader";
import { createCanvasRegistries, defaultCanvasRegistries } from "./registries";
import { collectDocFontRequests } from "./utils/collectDocFontRequests";
import { resolveCanvasMessages } from "../foundation/i18n/CanvasMessages";
import { darkCanvasTheme } from "../foundation/theme/themePresets";

/** Throws rather than answering null, so a reset or a handle never goes missing silently. */
const readScreenHandle = (
	screenRef: RefObject<CanvasScreenHandle | null>,
): CanvasScreenHandle => {
	if (screenRef.current === null) {
		throw new Error("the canvas screen did not attach its handle");
	}
	return screenRef.current;
};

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
	findImageSrc,
	pickImage,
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

	// The hooks below take `registries` as an argument: this sits above the provider
	// CanvasScreen renders, so reading the context here yields the default, missing
	// plugin types.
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

	// The embedded canvases' documents, mapped and measured with this canvas's
	// registries; read by their drawing and by the font and image enumerators.
	const [embeddedCanvasContentReader] = useState(() =>
		createEmbeddedCanvasContentReader(registries),
	);

	// Boxes derived from their content are re-measured through the reducer, the
	// one pass the slots cannot ask for; the counter covers the sites that measure
	// while they render instead (see useDocFonts).
	const { fontsNonce, isContentHidden } = useDocFonts({
		collectRequests: () =>
			collectDocFontRequests(
				state.objects,
				registries.objectTextStyleDefaults,
				embeddedCanvasContentReader,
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
	const { lookupResolvedImage, resolveImageBlob, adoptImage } = useDocImages(
		state.objects,
		resolveImage,
		embeddedCanvasContentReader,
	);

	const { noticeEntries, dispatchNotices, notifyError } = useCanvasNotices();

	useClipboardWrite(state.internalClipboard, notifyError);

	const screenRef = useRef<CanvasScreenHandle>(null);
	const resetGestureState = useCallback(() => {
		readScreenHandle(screenRef).resetGestureState();
	}, []);

	// Shared between the save-delivery and external-sync hooks so overlapping saves that
	// fold back out of order are still recognized as self-saves (#29).
	const selfSaveNonceTracker = useSelfSaveNonceTracker();

	useNotifySelectionChange(state.selection.objectIds, onSelectionChange);

	useNotifyViewportChange(state.viewport, onViewportChange);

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

	// The screen's handle is in place by now: a child's refs attach ahead of its
	// parent's. It stays the same object for the screen's lifetime.
	useImperativeHandle(ref, () => readScreenHandle(screenRef).canvasHandle, []);

	return (
		<CanvasScreen
			ref={screenRef}
			state={state}
			dispatch={dispatch}
			registries={registries}
			messages={mergedMessages}
			embeddedCanvasContentReader={embeddedCanvasContentReader}
			fontsNonce={fontsNonce}
			isContentHidden={isContentHidden}
			lookupResolvedImage={lookupResolvedImage}
			resolveImageBlob={resolveImageBlob}
			adoptImage={adoptImage}
			docLoadId={docLoadId}
			noticeEntries={noticeEntries}
			dispatchNotices={dispatchNotices}
			notifyError={notifyError}
			onUndo={onUndo}
			onRedo={onRedo}
			onExportImage={onExportImage}
			onOpenReference={onOpenReference}
			findImageSrc={findImageSrc}
			pickImage={pickImage}
			theme={theme}
			grid={grid}
			locale={locale}
			toolbar={toolbar}
			stencilBar={stencilBar}
			stencilLibrary={stencilLibrary}
			autoFocus={autoFocus}
			gestureHandling={gestureHandling}
			initialConfig={initialConfig}
		/>
	);
};
export const Canvas = memo(CanvasComponent);
