import {
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { createPortal } from "react-dom";

import { PARAGRAPH_KIND_MENU_ID } from "./pageMenuActions";
import { PagePills } from "./PagePills";
import { PageShortcutHelp } from "./PageShortcutHelp";
import { PageTextMenu } from "./PageTextMenu";
import { placeTextMenu } from "./utils/placeTextMenu";
import { LINK_SECTION_ID } from "../../commands/text/EditLinkCommand";
import { useCanvasFocusScope } from "../../hooks/useCanvasFocusScope";
import type { StyleIntent } from "../../style/StyleIntent";
import type { ToolbarSection } from "../../ui/menu/Toolbar/toolbarSections";
import type { PageEditor } from "../editor/createPageEditor";
import type { PageSummary } from "../editor/pageSummary";
import { useCloseOnOutsidePress } from "../hooks/useCloseOnOutsidePress";
import type { PageMenusActions, PageMenusState } from "../hooks/usePageMenus";

type PageControlsProps = {
	/** The element around the page. */
	frameRef: RefObject<HTMLElement | null>;
	/** What the page scrolls in; the menu over the text is put in there, to move with it. */
	scrollerRef: RefObject<HTMLElement | null>;
	editorRef: RefObject<PageEditor | null>;
	summary: PageSummary;
	menus: PageMenusState & PageMenusActions;
	/** False on a page only read and under `toolbar.show: false`: nothing is drawn. */
	areControlsShown: boolean;
	/** The host's `toolbar.sections`. */
	toolbarSections: ToolbarSection[] | undefined;
	/** Whether undo and redo are the host's to do; whether it has a step is not known here. */
	hasHostUndo: boolean;
	hasHostRedo: boolean;
	autoFocus: boolean;
	/** Puts the focus in the text. Must be stable. */
	focusText: () => void;
};

/**
 * What floats over a page: the pills, the menu over the selected text and the shortcut
 * help. The component is there also where none of it is drawn, because it keeps the focus in
 * the page.
 */
export const PageControls: React.FC<PageControlsProps> = ({
	frameRef,
	scrollerRef,
	editorRef,
	summary: { paragraphKind, hasHeadingNumbers, canUndo, canRedo, selectedText },
	menus: {
		openMenuId,
		isLinkFieldFocusRequested,
		isHelpOpen,
		settleLinkFieldFocus,
		close,
	},
	areControlsShown,
	toolbarSections,
	hasHostUndo,
	hasHostRedo,
	autoFocus,
	focusText,
}) => {
	const isMenuOffered =
		areControlsShown &&
		(openMenuId === PARAGRAPH_KIND_MENU_ID
			? paragraphKind.kind !== "none"
			: selectedText !== null &&
				(openMenuId !== LINK_SECTION_ID || selectedText.isLinkTarget));
	const shownMenuId = isMenuOffered ? openMenuId : null;
	const isLinkFieldShown = shownMenuId === LINK_SECTION_ID;

	const isLinkFieldLostRef = useRef(false);
	useLayoutEffect(() => {
		isLinkFieldLostRef.current =
			openMenuId === LINK_SECTION_ID && !isLinkFieldShown;
	});
	const readFrame = useCallback(() => frameRef.current, [frameRef]);
	const readFocusTarget = useCallback(
		() =>
			// In the text, the rest of an address being typed would replace the selected letters.
			isLinkFieldLostRef.current && frameRef.current?.tabIndex === 0
				? frameRef.current
				: { focus: focusText },
		[frameRef, focusText],
	);
	useCanvasFocusScope(frameRef, readFrame, readFocusTarget, autoFocus);
	useLayoutEffect(() => {
		// The last step undone by the keyboard disables the button it was asked by, which the
		// browser takes the focus off later on, and tells nobody.
		const { activeElement } = document;
		if (
			activeElement?.matches("[data-action]:disabled") === true &&
			frameRef.current?.contains(activeElement) === true
		) {
			focusText();
		}
	});
	// After the focus, which is put elsewhere for a link field that is lost.
	const isAnyLost =
		(openMenuId !== null && shownMenuId === null) ||
		(isHelpOpen && !areControlsShown);
	useEffect(() => {
		if (isAnyLost) {
			close();
		}
	}, [isAnyLost, close]);

	useCloseOnOutsidePress(shownMenuId, close, focusText);
	useLayoutEffect(() => {
		editorRef.current?.showLinkStretch(isLinkFieldShown);
	}, [editorRef, isLinkFieldShown]);

	const placeMenu = useCallback(() => {
		const lines = editorRef.current?.measureSelectedLines() ?? null;
		if (
			lines !== null &&
			frameRef.current !== null &&
			scrollerRef.current !== null
		) {
			placeTextMenu(frameRef.current, scrollerRef.current, lines);
		}
	}, [editorRef, frameRef, scrollerRef]);
	const watchSize = useCallback(
		(onChange: () => void) => {
			const observer = new ResizeObserver(onChange);
			if (scrollerRef.current !== null) {
				observer.observe(scrollerRef.current);
			}
			return () => {
				observer.disconnect();
			};
		},
		[scrollerRef],
	);
	const handleStyleIntent = useCallback(
		(intent: StyleIntent) => {
			editorRef.current?.applyStyleIntent(intent);
		},
		[editorRef],
	);

	if (!areControlsShown) {
		return null;
	}
	return (
		<>
			<PagePills
				sections={toolbarSections}
				paragraphKind={paragraphKind}
				hasHeadingNumbers={hasHeadingNumbers}
				isKindMenuOpen={shownMenuId === PARAGRAPH_KIND_MENU_ID}
				isUndoOffered={hasHostUndo || canUndo}
				isRedoOffered={hasHostRedo || canRedo}
			/>
			{selectedText !== null &&
				scrollerRef.current !== null &&
				createPortal(
					<PageTextMenu
						selectedText={selectedText}
						openMenuId={shownMenuId}
						isLinkFieldFocusRequested={isLinkFieldFocusRequested}
						placeMenu={placeMenu}
						watchSize={watchSize}
						onStyleIntent={handleStyleIntent}
						onMenuClose={close}
						onLinkFieldFocus={settleLinkFieldFocus}
					/>,
					scrollerRef.current,
				)}
			{isHelpOpen && <PageShortcutHelp onClose={close} />}
		</>
	);
};
