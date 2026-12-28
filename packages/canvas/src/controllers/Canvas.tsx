import {
	memo,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";

import type { CanvasProps } from "./CanvasProps";
import { CanvasScreen } from "./CanvasScreen";
import { ScreensContainer } from "./CanvasStyled";
import { readBackgroundBelow } from "./documents/readBackgroundBelow";
import { readDocAtPath } from "./documents/readDocAtPath";
import { createCanvasDocumentsHandle } from "./handles/createCanvasDocumentsHandle";
import { useCanvasDocumentsReducer } from "./hooks/useCanvasDocumentsReducer";
import { useCanvasNotices } from "./hooks/useCanvasNotices";
import { useCanvasScreens } from "./hooks/useCanvasScreens";
import { useClipboardWrite } from "./hooks/useClipboardWrite";
import { useDocFonts } from "./hooks/useDocFonts";
import { useDocImages } from "./hooks/useDocImages";
import { useNotifySaveRequest } from "./hooks/useNotifySaveRequest";
import { useNotifySelectionChange } from "./hooks/useNotifySelectionChange";
import { useNotifySidebarsChange } from "./hooks/useNotifySidebarsChange";
import { useNotifyViewportChange } from "./hooks/useNotifyViewportChange";
import { usePressRunGuard } from "./hooks/usePressRunGuard";
import { useSelfSaveNonceTracker } from "./hooks/useSelfSaveNonceTracker";
import { useSyncExternalDoc } from "./hooks/useSyncExternalDoc";
import { createEmbeddedCanvasContentCache } from "./hooks/utils/createEmbeddedCanvasContentCache";
import { createCanvasRegistries, defaultCanvasRegistries } from "./registries";
import { deriveEmbeddedCanvasRegistries } from "./registries/deriveEmbeddedCanvasRegistries";
import { collectDocFontRequests } from "./utils/collectDocFontRequests";
import { useLatestRef } from "../foundation/hooks/useLatestRef";
import { resolveCanvasMessages } from "../foundation/i18n/CanvasMessages";
import { darkCanvasTheme } from "../foundation/theme/themePresets";
import type { CanvasState } from "../states/canvas/CanvasState";
import { isSameJsonValue } from "../states/canvas/utils/isSameJsonValue";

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
	// each CanvasScreen renders, so reading the context here yields the default, missing
	// plugin types.
	const [registries] = useState(() =>
		initialConfig
			? createCanvasRegistries(initialConfig)
			: defaultCanvasRegistries,
	);
	const [embeddedRegistries] = useState(() =>
		deriveEmbeddedCanvasRegistries(registries),
	);

	// The embedded canvases' documents, mapped and measured with this canvas's
	// registries; read by their drawing, by opening one and by the font and image
	// enumerators.
	const [embeddedCanvasContentCache] = useState(() =>
		createEmbeddedCanvasContentCache(registries),
	);

	// initialConfig.viewport seeds the initial viewport so the first paint is already at
	// the host's pan/zoom (see useCanvasDocumentsReducer for the mount handoff).
	const { documents, dispatchDocuments, dispatchMain, dispatchOpened } =
		useCanvasDocumentsReducer(
			doc,
			registries,
			embeddedRegistries,
			embeddedCanvasContentCache,
			initialConfig?.viewport,
			initialConfig?.scrollBounds,
			initialConfig?.sidebars,
			viewOnly,
		);
	const { main, opened } = documents;
	const shownState = opened?.state ?? main;
	const openedCanvasIds = opened?.path.map(({ canvasId }) => canvasId) ?? [];

	const embeddedCanvasContentReader = embeddedCanvasContentCache.readContent;

	// Boxes derived from their content are re-measured through the reducer, the
	// one pass the slots cannot ask for; the counter covers the sites that measure
	// while they render instead (see useDocFonts).
	const { fontsNonce, isContentHidden } = useDocFonts({
		collectRequests: () =>
			collectDocFontRequests(
				main.objects,
				registries.objectTextStyleDefaults,
				embeddedCanvasContentReader,
			),
		// The generation is already advanced (useDocFonts), so the re-measure is
		// not answered from a measurement cached against the fallback face.
		onFacesChanged: () => {
			dispatchDocuments({ type: "REMEASURE_TEXT" });
		},
	});

	// The files the document names, fetched once each. A shape component is
	// synchronous, so the awaiting happens here and reaches the rendering layer as
	// a lookup (see useDocImages).
	const { lookupResolvedImage, resolveImageBlob, adoptImage } = useDocImages(
		main.objects,
		resolveImage,
		embeddedCanvasContentReader,
	);

	const { noticeEntries, dispatchNotices, notifyError } = useCanvasNotices();

	useClipboardWrite(main.internalClipboard, notifyError);

	const openKey = opened?.openKey ?? null;
	const {
		screensContainerRef,
		mainScreenRef,
		openedScreenRef,
		readMainScreen,
		readShownScreen,
		resetGestureState,
	} = useCanvasScreens(openKey, autoFocus);
	const documentsRef = useLatestRef(documents);
	// An opened canvas the incoming document leaves alone keeps what the person is in
	// the middle of there.
	const resetGestureStateForDocument = useCallback(
		(nextState: CanvasState | null) => {
			const { main: currentMain, opened: currentOpened } = documentsRef.current;
			if (nextState !== null && currentOpened !== null) {
				const readOpenedDoc = ({ objects }: CanvasState) =>
					readDocAtPath(
						objects,
						currentOpened.path.map(({ canvasId }) => canvasId),
						embeddedCanvasContentCache.readState,
					);
				const openedDoc = readOpenedDoc(currentMain);
				const nextOpenedDoc = readOpenedDoc(nextState);
				if (
					openedDoc !== null &&
					nextOpenedDoc !== null &&
					isSameJsonValue(openedDoc, nextOpenedDoc)
				) {
					readMainScreen().resetGestureState();
					return;
				}
			}
			resetGestureState();
		},
		[
			documentsRef,
			embeddedCanvasContentCache,
			readMainScreen,
			resetGestureState,
		],
	);

	// Shared between the save-delivery and external-sync hooks so overlapping saves that
	// fold back out of order are still recognized as self-saves (#29).
	const selfSaveNonceTracker = useSelfSaveNonceTracker();

	useNotifySelectionChange(shownState.selection.objectIds, onSelectionChange);

	// The main document's camera alone: a host keeps it and hands it back at the next mount,
	// which opens on the main document.
	useNotifyViewportChange(main.viewport, onViewportChange);

	useNotifySidebarsChange(
		main.isChromeExpanded,
		main.stencilLibraryPanel,
		main.propertyPanel,
		onSidebarsChange,
	);

	useNotifySaveRequest(main, onCommit, selfSaveNonceTracker, registries);

	useSyncExternalDoc({
		canvasDoc: doc,
		syncNonce,
		docLoadId,
		canvasState: main,
		dispatch: dispatchMain,
		resetGestureState: resetGestureStateForDocument,
		selfSaveNonceTracker,
		registries,
	});

	// The prop can flip mid-drag, so the recognizer lets go of the pointer
	// first, as for a doc sync. The mount value is already in the state. A
	// layout effect, so the chrome the flip hides is never painted for a frame.
	const isHostPreview = main.previewOwner === "host";
	useLayoutEffect(() => {
		if (viewOnly === isHostPreview) {
			return;
		}
		resetGestureState();
		dispatchMain({ type: "SET_HOST_VIEW_ONLY", isViewOnly: viewOnly });
	}, [viewOnly, isHostPreview, resetGestureState, dispatchMain]);

	const pressRunGuardHandlers = usePressRunGuard(openKey ?? 0, (commandId) => {
		const dispatchShown = opened === null ? dispatchMain : dispatchOpened;
		dispatchShown({ type: "COMMAND", commandId });
	});

	// Counted before the host hears of it, which may answer at once.
	const handleOpenedUndo = () => {
		dispatchDocuments({ type: "HOST_HISTORY_REQUESTED" });
		onUndo?.();
	};
	const handleOpenedRedo = () => {
		dispatchDocuments({ type: "HOST_HISTORY_REQUESTED" });
		onRedo?.();
	};

	// The main screen's handle is in place by now: a child's refs attach ahead of its
	// parent's. It stays the same object for the canvas's lifetime.
	useImperativeHandle(
		ref,
		() =>
			createCanvasDocumentsHandle(
				readMainScreen().canvasHandle,
				() => readShownScreen().canvasHandle,
			),
		[readMainScreen, readShownScreen],
	);

	const screenProps = {
		messages: mergedMessages,
		embeddedCanvasContentReader,
		fontsNonce,
		isContentHidden,
		lookupResolvedImage,
		resolveImageBlob,
		adoptImage,
		docLoadId,
		noticeEntries,
		dispatchNotices,
		notifyError,
		onExportImage,
		onOpenReference,
		findImageSrc,
		pickImage,
		theme,
		grid,
		locale,
		toolbar,
		stencilBar,
		stencilLibrary,
		gestureHandling,
		initialConfig,
	};

	return (
		<ScreensContainer ref={screensContainerRef} {...pressRunGuardHandlers}>
			<CanvasScreen
				{...screenProps}
				ref={mainScreenRef}
				state={main}
				dispatch={dispatchMain}
				openCanvasId={null}
				isHidden={opened !== null}
				backgroundBelow={undefined}
				registries={registries}
				onUndo={onUndo}
				onRedo={onRedo}
			/>
			{opened !== null && (
				<CanvasScreen
					{...screenProps}
					key={opened.openKey}
					ref={openedScreenRef}
					state={opened.state}
					dispatch={dispatchOpened}
					openCanvasId={openedCanvasIds[openedCanvasIds.length - 1]}
					isHidden={false}
					backgroundBelow={readBackgroundBelow(
						main,
						openedCanvasIds,
						embeddedCanvasContentCache.readState,
					)}
					registries={embeddedRegistries}
					onUndo={onUndo && handleOpenedUndo}
					onRedo={onRedo && handleOpenedRedo}
				/>
			)}
		</ScreensContainer>
	);
};
export const Canvas = memo(CanvasComponent);
