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
import type { CanvasProps } from "../CanvasProps";
import type { FileScreenHandle } from "../FileScreenHandle";
import { useHeldKeyGuard } from "./hooks/useHeldKeyGuard";
import { useIsTextInUse } from "./hooks/useIsTextInUse";
import { usePageEditor } from "./hooks/usePageEditor";
import { usePageMenus } from "./hooks/usePageMenus";
import { useShownPageScroll } from "./hooks/useShownPageScroll";
import { collectPageFontRequests } from "./hooks/utils/collectPageFontRequests";
import { createPagePresses } from "./hooks/utils/createPagePresses";
import { createPageScroll } from "./hooks/utils/createPageScroll";
import {
	PageColumn,
	PageFrame,
	PageOverlay,
	PageScroller,
} from "./PageScreenStyled";
import { PageControls } from "./ui/PageControls";
import { useConstant } from "../../foundation/hooks/useConstant";
import { CanvasLocaleContext } from "../../foundation/i18n/CanvasLocaleContext";
import { resolveCanvasMessages } from "../../foundation/i18n/CanvasMessages";
import { CanvasMessagesContext } from "../../foundation/i18n/CanvasMessagesContext";
import { buildThemeCssVars } from "../../foundation/theme/themeCssVars";
import { darkCanvasTheme } from "../../foundation/theme/themePresets";
import { resolveDocumentSurface } from "../../rendering/objects/utils/resolveDocumentSurface";
import { CanvasViewportElementRefContext } from "../CanvasViewportElementRefContext";
import { useNoticesHandle } from "../handles/useNoticesHandle";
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
	| "toolbar"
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
 * The Tab key stops at the frame and goes past the text, where it moves list items, to the
 * pills; Enter on the frame goes into the text and Escape out to the frame,
 * once no menu is open.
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
	toolbar,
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
	const readScroller = useCallback(() => scrollerRef.current, []);

	const { isContentHidden } = useDocFonts({
		collectRequests: () => collectPageFontRequests(page),
	});

	const pageScroll = useConstant(() =>
		createPageScroll(readScroller, initialConfig?.viewport?.minY ?? 0),
	);
	const areControlsShown = !viewOnly && toolbar?.show !== false;
	const isTextInUse = useIsTextInUse(scrollerRef, columnRef);
	const menus = usePageMenus();
	const { openMenuId, openLinkField, close: closeMenus, isHelpOpen } = menus;
	const showFromTop = useCallback(() => {
		pageScroll.scrollTo(0);
		closeMenus();
	}, [pageScroll, closeMenus]);
	/** Escape: closes the open menu, else goes to the frame. */
	const leave = (): void => {
		if (openMenuId !== null) {
			closeMenus();
		} else {
			frameRef.current?.focus();
		}
	};
	const { editorRef, summary } = usePageEditor({
		containerRef: columnRef,
		doc,
		docLoadId,
		syncNonce,
		isViewOnly: viewOnly,
		label: mergedMessages.pageDocumentLabel,
		isTextMenuOffered: areControlsShown && isTextInUse,
		onCommit,
		onUndo,
		onRedo,
		onLoad: showFromTop,
		onInputLost: () => {
			notifyError("pageInputLost");
		},
		onLinkRequest: openLinkField,
		onLeave: leave,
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
				isHelpOpen,
				notices: noticesHandle,
			}),
			readRootElement: () => frameRef.current,
		}),
		[pageScroll, editorRef, viewOnly, isHelpOpen, noticesHandle],
	);

	const guardHeldKey = useHeldKeyGuard(columnRef);
	const handleFrameKeyDown = (event: KeyboardEvent): void => {
		const isOnFrame = event.target === event.currentTarget;
		if (viewOnly || event.nativeEvent.isComposing) {
			return;
		}
		if (event.key === "Enter" && isOnFrame) {
			focusText();
		} else if (
			event.key === "Escape" &&
			(!isOnFrame || openMenuId !== null) &&
			// In a host's slot the key is the host's.
			!(event.target as Element).closest('[data-gesture="none"]')
		) {
			leave();
		} else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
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
			onKeyDownCapture={guardHeldKey}
			onKeyDown={handleFrameKeyDown}
			{...createPagePresses(editorRef, menus)}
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
					<CanvasLocaleContext.Provider value={locale}>
						<CanvasViewportElementRefContext.Provider value={frameRef}>
							<PageControls
								frameRef={frameRef}
								scrollerRef={scrollerRef}
								editorRef={editorRef}
								summary={summary}
								menus={menus}
								areControlsShown={areControlsShown}
								toolbarSections={toolbar?.sections}
								hasHostUndo={onUndo !== undefined}
								hasHostRedo={onRedo !== undefined}
								autoFocus={autoFocus}
								focusText={focusText}
							/>
						</CanvasViewportElementRefContext.Provider>
					</CanvasLocaleContext.Provider>
					<NoticeStack
						entries={noticeEntries}
						dispatchNotices={dispatchNotices}
					/>
				</PageOverlay>
			</CanvasMessagesContext.Provider>
		</PageFrame>
	);
};
