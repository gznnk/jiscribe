import { memo, useRef } from "react";

import { LinkMenuWrapper } from "./LinkMenuStyled";
import { useCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import {
	EDIT_LINK_COMMAND_ID,
	LINK_SECTION_ID,
} from "../../../../../commands/text/EditLinkCommand";
import {
	isMixedSelectionValue,
	selectionValueOr,
} from "../../../../../style/SelectionValue";
import { commandAction, toggleAction } from "../../../../../utils/menuActions";
import { LinkIcon } from "../../../../icons/LinkIcon";
import { LinkField } from "../../../common/LinkField";
import { useSelectionStyle } from "../../../SelectionStyleReaderContext";
import { ObjectMenuDropdownPanel } from "../../common/ObjectMenuDropdownPanel";
import { useCloseSectionWithoutText } from "../../hooks/useCloseSectionWithoutText";
import { useSubmenuPosition } from "../../hooks/useSubmenuPosition";
import {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "../../ObjectMenuStyled";
import type { ObjectMenuItemProps } from "../../ObjectMenuTypes";

type LinkMenuProps = Pick<
	ObjectMenuItemProps,
	"openSectionId" | "onStyleIntent"
> & {
	/** See LinkField. */
	selectionKey: string;
	/** Whether the link field is to take the focus (`linkFieldFocusRequest`). */
	isLinkFieldFocusRequested: boolean;
	onSectionClose: () => void;
	onLinkFieldFocus: () => void;
};

/**
 * Link menu: the field stating what the selected text links to, its button lit
 * while any of the text is a link. Left out while the selection has no text to
 * link.
 *
 * The button opens the field through the command the keyboard runs
 * (createEditLinkCommand), which is what puts the focus in it, and closes it as any
 * other section's does.
 */
const LinkMenuComponent: React.FC<LinkMenuProps> = ({
	selectionKey,
	openSectionId,
	isLinkFieldFocusRequested,
	onStyleIntent,
	onSectionClose,
	onLinkFieldFocus,
}) => {
	const messages = useCanvasMessages();
	const menuItemRef = useRef<HTMLDivElement>(null);
	const isOpen = openSectionId === LINK_SECTION_ID;
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		menuItemRef,
		isOpen,
	);

	const link = useSelectionStyle("link");
	const hasTextToLink = link.kind !== "none";
	const hasLink =
		isMixedSelectionValue(link) ||
		selectionValueOr(link, undefined) !== undefined;

	useCloseSectionWithoutText(isOpen, hasTextToLink, onSectionClose);
	if (!hasTextToLink) {
		return null;
	}

	return (
		<ObjectMenuItemPositioner ref={menuItemRef}>
			<ObjectMenuButton
				isActive={isOpen || hasLink}
				aria-pressed={hasLink}
				data-action={
					isOpen
						? toggleAction(LINK_SECTION_ID)
						: commandAction(EDIT_LINK_COMMAND_ID)
				}
				title={messages.menuLink}
			>
				<LinkIcon title={messages.menuLink} />
			</ObjectMenuButton>
			{isOpen && (
				<ObjectMenuDropdownPanel
					ref={submenuRef}
					placement={placement}
					offsetX={offsetX}
				>
					<LinkMenuWrapper>
						<LinkField
							selectionKey={selectionKey}
							isFocusRequested={isLinkFieldFocusRequested}
							onFocused={onLinkFieldFocus}
							onStyleIntent={onStyleIntent}
							onClose={onSectionClose}
						/>
					</LinkMenuWrapper>
				</ObjectMenuDropdownPanel>
			)}
		</ObjectMenuItemPositioner>
	);
};

export const LinkMenu = memo(LinkMenuComponent);
