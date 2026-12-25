import { readPage } from "@jiscribe/doc";
import {
	type Ref,
	useCallback,
	useImperativeHandle,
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
import { NoticeStack } from "../ui/feedback/NoticeStack";

type PageScreenProps = Pick<
	CanvasProps,
	| "doc"
	| "docLoadId"
	| "syncNonce"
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
		"noticeEntries" | "dispatchNotices"
	> & {
		ref?: Ref<FileScreenHandle>;
	};

/**
 * One page document as a sheet of text, scrolling in the frame it is given. The text can
 * be read, selected and copied, and its links opened; it cannot be edited, whatever
 * `viewOnly` says, which the handle alone reports.
 */
export const PageScreen = ({
	doc,
	docLoadId,
	syncNonce,
	onViewportChange,
	theme = darkCanvasTheme,
	locale = "en",
	messages,
	autoFocus = true,
	viewOnly = false,
	initialConfig,
	noticeEntries,
	dispatchNotices,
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
	const editorRef = usePageEditor({
		containerRef: columnRef,
		page,
		docLoadId,
		syncNonce,
		onLoad: scrollToTop,
	});
	useShownPageScroll(pageScroll, isContentHidden, onViewportChange);

	// While nothing can be written the element to scroll takes the focus, for the
	// browser's own keys to work on.
	useCanvasFocusScope(frameRef, readFrame, readScroller, autoFocus);

	const noticesHandle = useNoticesHandle(dispatchNotices);
	useImperativeHandle(
		ref,
		() => ({
			canvasHandle: createPageHandle({
				pageScroll,
				readVersion: () => {
					if (editorRef.current === null) {
						throw new Error("the page is not on screen");
					}
					return editorRef.current.readVersion();
				},
				isViewOnly: viewOnly,
				notices: noticesHandle,
			}),
			readRootElement: readFrame,
		}),
		[pageScroll, editorRef, viewOnly, noticesHandle, readFrame],
	);

	return (
		<PageFrame
			ref={frameRef}
			data-canvas-screen="page"
			style={{
				...themeCssVars,
				backgroundColor: resolveDocumentSurface(doc.background),
			}}
		>
			<PageScroller
				ref={scrollerRef}
				tabIndex={0}
				role="region"
				aria-label={mergedMessages.pageDocumentLabel}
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
