import { memo, useEffect, useLayoutEffect, useMemo } from "react";

import { TextMenuContainer } from "./PageControlsStyled";
import { TEXT_COLOR_MENU_ID } from "./pageMenuActions";
import { TextColorMenu } from "./TextColorMenu";
import { useCanvasMessages } from "../../../foundation/i18n/CanvasMessagesContext";
import { BoldIcon } from "../../ui/icons/BoldIcon";
import { CodeIcon } from "../../ui/icons/CodeIcon";
import { ItalicIcon } from "../../ui/icons/ItalicIcon";
import { StrikethroughIcon } from "../../ui/icons/StrikethroughIcon";
import { useTextFormatToggles } from "../../ui/menu/hooks/useTextFormatToggles";
import { HighlightMenu } from "../../ui/menu/ObjectMenu/items/HighlightMenu";
import { LinkMenu } from "../../ui/menu/ObjectMenu/items/LinkMenu";
import { ObjectMenuButton } from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import type { StyleIntentUpdater } from "../../ui/menu/ObjectMenu/ObjectMenuTypes";
import type { SelectionStyleReader } from "../../ui/menu/SelectionStyleReaderContext";
import { SelectionStyleReaderContext } from "../../ui/menu/SelectionStyleReaderContext";
import type { SelectedText } from "../editor/pageSummary";
import { PAGE_CONTROL_ATTRIBUTE } from "../pageDomAttributes";

const TextFormatButtons: React.FC = () => {
	const messages = useCanvasMessages();
	const toggles = useTextFormatToggles();
	return [
		{ toggle: toggles.bold, Icon: BoldIcon, title: messages.menuBold },
		{ toggle: toggles.italic, Icon: ItalicIcon, title: messages.menuItalic },
		{
			toggle: toggles.strikethrough,
			Icon: StrikethroughIcon,
			title: messages.menuStrikethrough,
		},
		{ toggle: toggles.code, Icon: CodeIcon, title: messages.menuCode },
	].map(({ toggle: { action, isActive }, Icon, title }) => (
		<ObjectMenuButton
			key={action}
			type="button"
			isActive={isActive}
			aria-pressed={isActive}
			data-action={action}
			title={title}
		>
			<Icon title={title} />
		</ObjectMenuButton>
	));
};

type MenuPlacerProps = {
	/** Puts the menu where it belongs now. */
	placeMenu: () => void;
	revision: number;
	openMenuId: string | null;
};

/**
 * Places the menu whenever the text, the selection or the page's width is another, and
 * when one of its panels opens. Drawn as the menu's first child, for its effect to run
 * ahead of the panels', which measure themselves against the menu (useSubmenuPosition).
 */
const MenuPlacer: React.FC<MenuPlacerProps> = ({
	placeMenu,
	revision,
	openMenuId,
}) => {
	useLayoutEffect(() => {
		placeMenu();
	}, [placeMenu, revision, openMenuId]);
	return null;
};

type PageTextMenuProps = {
	selectedText: SelectedText;
	/** The open one of the menus, or one that is not drawn here. */
	openMenuId: string | null;
	isLinkFieldFocusRequested: boolean;
	placeMenu: () => void;
	/** Calls back when the size of what the page scrolls in changes; returns what ends that. */
	watchSize: (onChange: () => void) => () => void;
	onStyleIntent: StyleIntentUpdater;
	onMenuClose: () => void;
	onLinkFieldFocus: () => void;
};

/** The small menu over the selected text of a page, which styles it. */
const PageTextMenuComponent: React.FC<PageTextMenuProps> = ({
	selectedText: { styles, revision },
	openMenuId,
	isLinkFieldFocusRequested,
	placeMenu,
	watchSize,
	onStyleIntent,
	onMenuClose,
	onLinkFieldFocus,
}) => {
	const readStyle = useMemo(
		// A canvas's parts ask for the underline too, which the text of a page has none of.
		() =>
			((kind: string) =>
				Object.hasOwn(styles, kind)
					? styles[kind as keyof typeof styles]
					: { kind: "none" }) as SelectionStyleReader,
		[styles],
	);
	useEffect(() => watchSize(placeMenu), [watchSize, placeMenu]);
	return (
		<SelectionStyleReaderContext value={readStyle}>
			<TextMenuContainer
				data-testid="page-text-menu"
				{...{ [PAGE_CONTROL_ATTRIBUTE]: "textMenu" }}
			>
				<MenuPlacer
					placeMenu={placeMenu}
					revision={revision}
					openMenuId={openMenuId}
				/>
				<TextFormatButtons />
				<LinkMenu
					// It goes once the text is not the one it was opened for (PageControls).
					selectionKey="page"
					openSectionId={openMenuId}
					isLinkFieldFocusRequested={isLinkFieldFocusRequested}
					onStyleIntent={onStyleIntent}
					onSectionClose={onMenuClose}
					onLinkFieldFocus={onLinkFieldFocus}
				/>
				<HighlightMenu
					openSectionId={openMenuId}
					onSectionClose={onMenuClose}
				/>
				<TextColorMenu isOpen={openMenuId === TEXT_COLOR_MENU_ID} />
			</TextMenuContainer>
		</SelectionStyleReaderContext>
	);
};

export const PageTextMenu = memo(PageTextMenuComponent);
