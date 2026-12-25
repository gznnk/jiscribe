import { readTextMeasurementGeneration } from "@jiscribe/doc";
import {
	type Ref,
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
import { CanvasStack } from "./CanvasStyled";
import type { FileScreenHandle } from "./FileScreenHandle";
import { createCanvasFileHandle } from "./handles/createCanvasFileHandle";
import { useCanvasFileReducer } from "./hooks/useCanvasFileReducer";
import { useCanvasFocusScope } from "./hooks/useCanvasFocusScope";
import { useClipboardWrite } from "./hooks/useClipboardWrite";
import { useDocFonts } from "./hooks/useDocFonts";
import { useDocImages } from "./hooks/useDocImages";
import { useErrorNotification } from "./hooks/useErrorNotification";
import { useNotifySaveRequest } from "./hooks/useNotifySaveRequest";
import { useNotifySelectionChange } from "./hooks/useNotifySelectionChange";
import { useNotifySidebarsChange } from "./hooks/useNotifySidebarsChange";
import { useNotifyViewportChange } from "./hooks/useNotifyViewportChange";
import { usePressRunGuard } from "./hooks/usePressRunGuard";
import { useSelfSaveNonceTracker } from "./hooks/useSelfSaveNonceTracker";
import { useSyncExternalDoc } from "./hooks/useSyncExternalDoc";
import { createNestedCanvasContentCache } from "./hooks/utils/createNestedCanvasContentCache";
import { createCanvasRegistries, defaultCanvasRegistries } from "./registries";
import { deriveNestedCanvasRegistries } from "./registries/deriveNestedCanvasRegistries";
import { collectDocFontRequests } from "./utils/collectDocFontRequests";
import { useLatestRef } from "../foundation/hooks/useLatestRef";
import { resolveCanvasMessages } from "../foundation/i18n/CanvasMessages";
import { darkCanvasTheme } from "../foundation/theme/themePresets";
import type { CanvasState } from "../states/canvas/CanvasState";
import { isSameJsonValue } from "../states/canvas/utils/isSameJsonValue";
import { isNestedCanvasState } from "../states/objects/primitives/canvas/NestedCanvasState";

/** Throws rather than answering null, so a reset or a handle never goes missing silently. */
const readScreenHandle = (
	screenRef: RefObject<CanvasScreenHandle | null>,
): CanvasScreenHandle => {
	if (screenRef.current === null) {
		throw new Error("the canvas screen did not attach its handle");
	}
	return screenRef.current;
};

type CanvasFileProps = Omit<CanvasProps, "ref"> & {
	ref?: Ref<FileScreenHandle>;
};

/**
 * One file as a canvas: its state, and what outlives a screen (saving, syncing, the
 * loaded fonts and images), with the {@link CanvasScreen} of the file's own document
 * and, while a `canvas` object is opened, that one's over it.
 */
export const CanvasFile = ({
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
}: CanvasFileProps) => {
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
	const [nestedRegistries] = useState(() =>
		deriveNestedCanvasRegistries(registries),
	);

	// The nested canvases' documents, mapped and measured with this canvas's
	// registries; read by their drawing, by opening one and by the font and image
	// enumerators.
	const [nestedCanvasContentCache] = useState(() =>
		createNestedCanvasContentCache(registries),
	);

	// initialConfig.viewport seeds the initial viewport so the first paint is already at
	// the host's pan/zoom (see useCanvasFileReducer for the mount handoff).
	const { file, dispatchFile, dispatchOuter, dispatchOpened } =
		useCanvasFileReducer(
			doc,
			registries,
			nestedRegistries,
			nestedCanvasContentCache.readState,
			initialConfig?.viewport,
			initialConfig?.scrollBounds,
			initialConfig?.sidebars,
			viewOnly,
		);
	const { outer, opened } = file;
	const shownState = opened?.state ?? outer;

	const nestedCanvasContentReader = nestedCanvasContentCache.readContent;
	// Ahead of whatever reads the document an edit in the opened canvas just made: the
	// enumerators below, and the frame once it is drawn again. Filling the cache is no
	// side effect a render may not have: they would fill it themselves, only with
	// objects made anew.
	const openedFrame = opened && outer.objects[opened.frameId];
	if (
		opened !== null &&
		isNestedCanvasState(openedFrame) &&
		opened.committed.textMeasurementGeneration ===
			readTextMeasurementGeneration()
	) {
		nestedCanvasContentCache.adoptState(
			openedFrame.doc,
			opened.committed.source,
		);
	}

	// Boxes derived from their content are re-measured through the reducer, the
	// one pass the slots cannot ask for; the counter covers the sites that measure
	// while they render instead (see useDocFonts).
	const { fontsNonce, isContentHidden } = useDocFonts({
		collectRequests: () =>
			collectDocFontRequests(
				outer.objects,
				registries.objectTextStyleDefaults,
				nestedCanvasContentReader,
			),
		// The generation is already advanced (useDocFonts), so the re-measure is
		// not answered from a measurement cached against the fallback face.
		onFacesChanged: () => {
			dispatchFile({ type: "REMEASURE_TEXT" });
		},
	});

	// The files the document names, fetched once each. A shape component is
	// synchronous, so the awaiting happens here and reaches the rendering layer as
	// a lookup (see useDocImages).
	const { lookupResolvedImage, resolveImageBlob } = useDocImages(
		outer.objects,
		resolveImage,
		nestedCanvasContentReader,
	);

	// Single toast slot shared by every error source (clipboard, export).
	const { errorNotification, notifyError } = useErrorNotification();

	useClipboardWrite(outer.internalClipboard, notifyError);

	const stackRef = useRef<HTMLDivElement>(null);
	const outerScreenRef = useRef<CanvasScreenHandle>(null);
	const openedScreenRef = useRef<CanvasScreenHandle>(null);
	const readShownScreen = useCallback(
		(): CanvasScreenHandle =>
			openedScreenRef.current ?? readScreenHandle(outerScreenRef),
		[],
	);
	const resetGestureState = useCallback(() => {
		readScreenHandle(outerScreenRef).resetGestureState();
		openedScreenRef.current?.resetGestureState();
	}, []);
	const fileRef = useLatestRef(file);
	// An opened canvas the incoming document leaves alone keeps what the person is in
	// the middle of there.
	const resetGestureStateForDocument = useCallback(
		(nextState: CanvasState | null) => {
			const { outer: currentOuter, opened: currentOpened } = fileRef.current;
			if (nextState !== null && currentOpened !== null) {
				const frame = currentOuter.objects[currentOpened.frameId];
				const nextFrame = nextState.objects[currentOpened.frameId];
				if (
					isNestedCanvasState(frame) &&
					isNestedCanvasState(nextFrame) &&
					isSameJsonValue(frame.doc, nextFrame.doc)
				) {
					readScreenHandle(outerScreenRef).resetGestureState();
					return;
				}
			}
			resetGestureState();
		},
		[fileRef, resetGestureState],
	);

	// Shared between the save-delivery and external-sync hooks so overlapping saves that
	// fold back out of order are still recognized as self-saves (#29).
	const selfSaveNonceTracker = useSelfSaveNonceTracker();

	useNotifySelectionChange(shownState.selection.objectIds, onSelectionChange);

	// The file's own camera alone: a host keeps it and hands it back at the next mount,
	// which opens on the file's own document.
	useNotifyViewportChange(outer.viewport, onViewportChange);

	useNotifySidebarsChange(
		outer.isChromeExpanded,
		outer.stencilLibraryPanel,
		outer.propertyPanel,
		onSidebarsChange,
	);

	useNotifySaveRequest(outer, onCommit, selfSaveNonceTracker, registries);

	useSyncExternalDoc({
		canvasDoc: doc,
		syncNonce,
		docLoadId,
		canvasState: outer,
		dispatch: dispatchOuter,
		resetGestureState: resetGestureStateForDocument,
		selfSaveNonceTracker,
		registries,
	});

	// The prop can flip mid-drag, so the recognizer lets go of the pointer
	// first, as for a doc sync. The mount value is already in the state. A
	// layout effect, so the chrome the flip hides is never painted for a frame.
	const isHostPreview = outer.previewOwner === "host";
	useLayoutEffect(() => {
		if (viewOnly === isHostPreview) {
			return;
		}
		resetGestureState();
		dispatchOuter({ type: "SET_HOST_VIEW_ONLY", isViewOnly: viewOnly });
	}, [viewOnly, isHostPreview, resetGestureState, dispatchOuter]);

	// The press that opened a canvas belongs to the screen it covers now.
	const openKey = opened?.openKey ?? null;
	useLayoutEffect(() => {
		if (openKey !== null) {
			readScreenHandle(outerScreenRef).resetGestureState();
		}
	}, [openKey]);

	const readShownRootElement = useCallback(
		() => readShownScreen().readRootElement(),
		[readShownScreen],
	);
	// The root of the screen in sight takes the focus itself.
	useCanvasFocusScope(
		stackRef,
		readShownRootElement,
		readShownRootElement,
		autoFocus,
	);

	const pressRunGuardHandlers = usePressRunGuard(openKey ?? 0, (commandId) => {
		const dispatchShown = opened === null ? dispatchOuter : dispatchOpened;
		dispatchShown({ type: "COMMAND", commandId });
	});

	// Counted before the host hears of it, which may answer at once.
	const handleOpenedUndo = () => {
		dispatchFile({ type: "HOST_HISTORY_REQUESTED" });
		onUndo?.();
	};
	const handleOpenedRedo = () => {
		dispatchFile({ type: "HOST_HISTORY_REQUESTED" });
		onRedo?.();
	};

	useImperativeHandle(
		ref,
		() => ({
			canvasHandle: createCanvasFileHandle(
				() => readScreenHandle(outerScreenRef).canvasHandle,
				() => readShownScreen().canvasHandle,
			),
			readRootElement: () => stackRef.current,
		}),
		[readShownScreen],
	);

	const screenProps = {
		messages: mergedMessages,
		nestedCanvasContentReader,
		fontsNonce,
		isContentHidden,
		lookupResolvedImage,
		resolveImageBlob,
		errorNotification,
		notifyError,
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
	};

	return (
		<CanvasStack ref={stackRef} {...pressRunGuardHandlers}>
			<CanvasScreen
				{...screenProps}
				ref={outerScreenRef}
				state={outer}
				dispatch={dispatchOuter}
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
					openCanvasId={opened.frameId}
					isHidden={false}
					backgroundBelow={outer.background}
					registries={nestedRegistries}
					onUndo={onUndo && handleOpenedUndo}
					onRedo={onRedo && handleOpenedRedo}
				/>
			)}
		</CanvasStack>
	);
};
