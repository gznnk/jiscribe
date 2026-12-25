import { readPage } from "@jiscribe/doc";
import {
	type DragEvent,
	type KeyboardEvent,
	type Ref,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";

import { createPageHandle } from "./createPageHandle";
import { usePageEditor } from "./hooks/usePageEditor";
import { useShownPageScroll } from "./hooks/useShownPageScroll";
import { collectPageFontRequests } from "./hooks/utils/collectPageFontRequests";
import { createPageScroll } from "./hooks/utils/createPageScroll";
import {
	PageColumn,
	PageFrame,
	PageOverlay,
	PageScroller,
} from "./PageScreenStyled";
import { useConstant } from "../../foundation/hooks/useConstant";
import { resolveCanvasMessages } from "../../foundation/i18n/CanvasMessages";
import { CanvasMessagesContext } from "../../foundation/i18n/CanvasMessagesContext";
import { buildThemeCssVars } from "../../foundation/theme/themeCssVars";
import { darkCanvasTheme } from "../../foundation/theme/themePresets";
import { resolveDocumentSurface } from "../../rendering/objects/utils/resolveDocumentSurface";
import type { CanvasProps } from "../CanvasProps";
import type { FileScreenHandle } from "../FileScreenHandle";
import { useNoticesHandle } from "../handles/useNoticesHandle";
import { useCanvasFocusScope } from "../hooks/useCanvasFocusScope";
import type { useCanvasNotices } from "../hooks/useCanvasNotices";
import { useDocFonts } from "../hooks/useDocFonts";
import { useNotifySelectionChange } from "../hooks/useNotifySelectionChange";
import { NoticeStack } from "../ui/feedback/NoticeStack";

type PageScreenProps = Pick<
	CanvasProps,
	| "doc"
	| "docLoadId"
	| "syncNonce"
	| "onCommit"
	| "onUndo"
	| "onRedo"
	| "onSelectionChange"
	| "onViewportChange"
	| "theme"
	| "locale"
	| "messages"
	| "autoFocus"
	| "viewOnly"
	| "initialConfig"
> &
	Pick<
		ReturnType<typeof useCanvasNotices>,
		"noticeEntries" | "dispatchNotices" | "notifyError"
	> & {
		ref?: Ref<FileScreenHandle>;
	};

/** Whether what is dragged over the page is files, of which a page takes none. */
const isFileDrag = ({ dataTransfer }: DragEvent): boolean =>
	dataTransfer.types.includes("Files");

/** Keeps the browser from opening a file dropped on the page; the host still hears of it. */
const refuseFiles = (event: DragEvent): void => {
	if (isFileDrag(event)) {
		event.preventDefault();
	}
};

/**
 * One page document as a sheet of text to write on, scrolling in the frame it is given.
 * Under `viewOnly` the text can be read, selected and copied, and its links opened.
 *
 * The Tab key stops at the frame and goes past the text, where it is a key like any
 * other; Enter on the frame goes into the text and Escape out to the frame.
 */
export const PageScreen = ({
	doc,
	docLoadId,
	syncNonce,
	onCommit,
	onUndo,
	onRedo,
	onSelectionChange,
	onViewportChange,
	theme = darkCanvasTheme,
	locale = "en",
	messages,
	autoFocus = true,
	viewOnly = false,
	initialConfig,
	noticeEntries,
	dispatchNotices,
	notifyError,
	ref,
}: PageScreenProps) => {
	const page = readPage(doc);
	if (page === null) {
		throw new Error("the document is no page document");
	}
	const mergedMessages = useMemo(
		() => resolveCanvasMessages(locale, messages),
		[locale, messages],
	);
	const themeCssVars = useMemo(
		() => buildThemeCssVars(theme.tokens),
		[theme.tokens],
	);

	const frameRef = useRef<HTMLDivElement>(null);
	const scrollerRef = useRef<HTMLDivElement>(null);
	const columnRef = useRef<HTMLDivElement>(null);
	const readFrame = useCallback(() => frameRef.current, []);
	const readScroller = useCallback(() => scrollerRef.current, []);

	const { isContentHidden } = useDocFonts({
		collectRequests: () => collectPageFontRequests(page),
	});

	const pageScroll = useConstant(() =>
		createPageScroll(readScroller, initialConfig?.viewport?.minY ?? 0),
	);
	const scrollToTop = useCallback(() => {
		pageScroll.scrollTo(0);
	}, [pageScroll]);
	const { editorRef, summary } = usePageEditor({
		containerRef: columnRef,
		doc,
		docLoadId,
		syncNonce,
		isViewOnly: viewOnly,
		label: mergedMessages.pageDocumentLabel,
		onCommit,
		onUndo,
		onRedo,
		onLoad: scrollToTop,
		onInputLost: () => {
			notifyError("pageInputLost");
		},
		onLeave: () => {
			frameRef.current?.focus();
		},
	});
	const placeCaretInSight = useCallback(() => {
		const scroller = scrollerRef.current;
		// At the top the caret is where it belongs. Further down the first letter typed
		// would scroll there.
		if (scroller !== null && scroller.scrollTop > 0) {
			editorRef.current?.placeCaretInSight(
				scroller.getBoundingClientRect().top,
			);
		}
	}, [editorRef]);
	useShownPageScroll(
		pageScroll,
		isContentHidden,
		onViewportChange,
		placeCaretInSight,
	);
	useNotifySelectionChange(summary.selectedIds, onSelectionChange);

	const focusText = useCallback((): void => {
		if (editorRef.current?.focus() !== true) {
			// Nothing can be written: what scrolls takes the focus, for the browser's own keys
			// to work on.
			scrollerRef.current?.focus();
		}
	}, [editorRef]);
	const readFocusTarget = useCallback(
		() => ({ focus: focusText }),
		[focusText],
	);
	useCanvasFocusScope(frameRef, readFrame, readFocusTarget, autoFocus);
	useLayoutEffect(() => {
		if (scrollerRef.current?.contains(document.activeElement) === true) {
			focusText();
		}
	}, [viewOnly, focusText]);

	const noticesHandle = useNoticesHandle(dispatchNotices);
	useImperativeHandle(
		ref,
		() => ({
			canvasHandle: createPageHandle({
				pageScroll,
				readEditor: () => {
					if (editorRef.current === null) {
						throw new Error("the page is not on screen");
					}
					return editorRef.current;
				},
				isViewOnly: viewOnly,
				notices: noticesHandle,
			}),
			readRootElement: readFrame,
		}),
		[pageScroll, editorRef, viewOnly, noticesHandle, readFrame],
	);

	const handleFrameKeyDown = (event: KeyboardEvent): void => {
		if (
			event.key === "Enter" &&
			event.target === event.currentTarget &&
			!viewOnly
		) {
			event.preventDefault();
			event.stopPropagation();
			focusText();
		}
	};

	return (
		<PageFrame
			ref={frameRef}
			data-canvas-screen="page"
			{...(!viewOnly && {
				tabIndex: 0,
				role: "group",
				"aria-label": mergedMessages.pageDocumentLabel,
			})}
			style={{
				...themeCssVars,
				backgroundColor: resolveDocumentSurface(
					summary.background ?? undefined,
				),
			}}
			onKeyDown={handleFrameKeyDown}
			onDragOver={refuseFiles}
			onDrop={refuseFiles}
		>
			<PageScroller
				ref={scrollerRef}
				{...(viewOnly
					? {
							tabIndex: 0,
							role: "region",
							"aria-label": mergedMessages.pageDocumentLabel,
						}
					: {
							// A press on the scroll bar puts the focus here, on its way to the text.
							tabIndex: -1,
							onFocus: (event) => {
								if (event.target === event.currentTarget) {
									focusText();
								}
							},
						})}
			>
				{/* Not `visibility: hidden`, under which nothing in it could take the focus */}
				<PageColumn
					ref={columnRef}
					style={isContentHidden ? { opacity: 0 } : undefined}
				/>
			</PageScroller>
			<CanvasMessagesContext.Provider value={mergedMessages}>
				<PageOverlay>
					<NoticeStack
						entries={noticeEntries}
						dispatchNotices={dispatchNotices}
					/>
				</PageOverlay>
			</CanvasMessagesContext.Provider>
		</PageFrame>
	);
};
