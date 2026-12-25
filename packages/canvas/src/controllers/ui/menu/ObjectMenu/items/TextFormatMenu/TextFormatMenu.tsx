import { memo } from "react";

import { useCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import { readSelectionKey } from "../../../../../selection/readers/readSelectionKey";
import { BoldIcon } from "../../../../icons/BoldIcon";
import { useTextFormatToggles } from "../../../hooks/useTextFormatToggles";
import { ObjectMenuButton } from "../../ObjectMenuStyled";
import type { ObjectMenuItemProps } from "../../ObjectMenuTypes";
import { HighlightMenu } from "../HighlightMenu";
import { LinkMenu } from "../LinkMenu";

type TextFormatMenuProps = Pick<
	ObjectMenuItemProps,
	"selection" | "openSectionId" | "onStyleIntent"
> & {
	/** Whether the link field is to take the focus (`linkFieldFocusRequest`). */
	isLinkFieldFocusRequested: boolean;
	/** Closes the open section (CLOSE_OBJECT_MENU_SECTION). */
	onSectionClose: () => void;
	/** The link field has taken the focus it was asked to (LINK_FIELD_FOCUSED). */
	onLinkFieldFocus: () => void;
};

/**
 * Text format menu: a Bold toggle laid out on the menu itself, then the highlight
 * and link menus, whether the whole object or a picked part is selected. The other
 * formats live in the properties sidebar (TextFormatItem) and the keyboard, not
 * here.
 * The Bold button runs the bold command, the one Ctrl/Cmd+B runs too (see
 * useTextFormatToggles).
 */
const TextFormatMenuComponent: React.FC<TextFormatMenuProps> = ({
	selection,
	openSectionId,
	isLinkFieldFocusRequested,
	onStyleIntent,
	onSectionClose,
	onLinkFieldFocus,
}) => {
	const messages = useCanvasMessages();
	const { bold } = useTextFormatToggles();

	return (
		<>
			<ObjectMenuButton
				isActive={bold.isActive}
				aria-pressed={bold.isActive}
				data-action={bold.action}
				title={messages.menuBold}
			>
				<BoldIcon title={messages.menuBold} />
			</ObjectMenuButton>
			<HighlightMenu
				openSectionId={openSectionId}
				onSectionClose={onSectionClose}
			/>
			<LinkMenu
				selectionKey={readSelectionKey(selection)}
				openSectionId={openSectionId}
				isLinkFieldFocusRequested={isLinkFieldFocusRequested}
				onStyleIntent={onStyleIntent}
				onSectionClose={onSectionClose}
				onLinkFieldFocus={onLinkFieldFocus}
			/>
		</>
	);
};

export const TextFormatMenu = memo(TextFormatMenuComponent);
