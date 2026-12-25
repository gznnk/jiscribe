import { isPageDocument } from "@jiscribe/doc";
import { memo, type RefObject, useImperativeHandle, useRef } from "react";

import { CanvasFile } from "./CanvasFile";
import type { CanvasProps } from "./CanvasProps";
import type { CanvasSidebarsState } from "./CanvasTypes";
import type { FileScreenHandle } from "./FileScreenHandle";
import { createCanvasFileHandle } from "./handles/createCanvasFileHandle";
import { useCanvasNotices } from "./hooks/useCanvasNotices";
import { useFileScreen } from "./hooks/useFileScreen";
import { useSelectionReport } from "./hooks/useSelectionReport";
import { useShownScreenCommit } from "./hooks/useShownScreenCommit";
import { PageScreen } from "./page/PageScreen";
import { useConstant } from "../foundation/hooks/useConstant";

/** Throws rather than answering null, so a call on the handle never goes missing silently. */
const readFileScreenHandle = (
	screenRef: RefObject<FileScreenHandle | null>,
): FileScreenHandle => {
	if (screenRef.current === null) {
		throw new Error(
			"the canvas is not mounted, and its handle answers only while it is",
		);
	}
	return screenRef.current;
};

const CanvasComponent = ({ ref, ...hostProps }: CanvasProps) => {
	const {
		doc,
		onCommit,
		onSelectionChange,
		onSidebarsChange,
		autoFocus = true,
		viewOnly = false,
	} = hostProps;

	const screenRef = useRef<FileScreenHandle>(null);
	const lastSidebarsRef = useRef<CanvasSidebarsState | null>(null);

	const screen = useFileScreen({
		doc,
		autoFocus,
		initialConfig: hostProps.initialConfig,
		readIsFocusInside: () =>
			screenRef.current?.readRootElement()?.contains(document.activeElement) ===
			true,
		readLastSidebars: () => lastSidebarsRef.current,
	});
	const commitFromShownScreen = useShownScreenCommit(screen.kind, onCommit);
	const reportSelection = useSelectionReport(screen.kind, onSelectionChange);
	const reportSidebars = (sidebars: CanvasSidebarsState): void => {
		lastSidebarsRef.current = sidebars;
		onSidebarsChange?.(sidebars);
	};

	// The file's, whatever it is shown as: a change of its kind leaves them up.
	const notices = useCanvasNotices();

	// One handle for as long as the canvas is mounted: a host may read the ref once and
	// hold on to it, whatever screen is in sight by the time it calls.
	const canvasHandle = useConstant(() => {
		const readHandle = () => readFileScreenHandle(screenRef).canvasHandle;
		return createCanvasFileHandle(readHandle, readHandle);
	});
	useImperativeHandle(ref, () => canvasHandle, [canvasHandle]);

	if (screen.kind === "page") {
		return (
			<PageScreen
				ref={screenRef}
				doc={doc}
				docLoadId={hostProps.docLoadId}
				syncNonce={hostProps.syncNonce}
				onCommit={commitFromShownScreen}
				onUndo={hostProps.onUndo}
				onRedo={hostProps.onRedo}
				onSelectionChange={reportSelection}
				onViewportChange={hostProps.onViewportChange}
				theme={hostProps.theme}
				locale={hostProps.locale}
				messages={hostProps.messages}
				toolbar={hostProps.toolbar}
				viewOnly={viewOnly}
				autoFocus={screen.autoFocus}
				initialConfig={screen.initialConfig}
				noticeEntries={notices.noticeEntries}
				dispatchNotices={notices.dispatchNotices}
				notifyError={notices.notifyError}
			/>
		);
	}
	// Only where the host leaves `page` out of its object types. A shape drawn on that
	// canvas would be saved beside the page, a file the parser refuses. And no save may
	// come of the page arriving: a text edit open in the drawing before it is committed
	// then, by which time the document to save is the page.
	const isPageOnCanvas = isPageDocument(doc);
	return (
		<CanvasFile
			{...hostProps}
			ref={screenRef}
			onCommit={isPageOnCanvas ? undefined : commitFromShownScreen}
			onSelectionChange={reportSelection}
			onSidebarsChange={reportSidebars}
			autoFocus={screen.autoFocus}
			initialConfig={screen.initialConfig}
			viewOnly={viewOnly || isPageOnCanvas}
			{...notices}
		/>
	);
};

/**
 * The component a host mounts for a file. It draws nothing itself: a page document is
 * shown by {@link PageScreen}, any other by {@link CanvasFile}, and this is what stays
 * when the document changes from the one kind to the other.
 */
export const Canvas = memo(CanvasComponent);
