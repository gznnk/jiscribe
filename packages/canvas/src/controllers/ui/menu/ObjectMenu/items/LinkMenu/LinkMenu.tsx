import { memo, useEffect, useRef } from "react";

import { LinkMenuWrapper } from "./LinkMenuStyled";
import { useCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import {
	EDIT_LINK_COMMAND_ID,
	LINK_SECTION_ID,
} from "../../../../../commands/text/EditLinkCommand";
import {
	commandAction,
	toggleAction,
} from "../../../../../gestures/handlers/menu/utils/menuActions";
import {
	isMixedSelectionValue,
	selectionValueOr,
} from "../../../../../style/SelectionValue";
import { LinkIcon } from "../../../../icons/LinkIcon";
import { LinkField } from "../../../common/LinkField";
import { useSelectionStyle } from "../../../SelectionStyleReaderContext";
import { ObjectMenuDropdownPanel } from "../../common/ObjectMenuDropdownPanel";
import { useSubmenuPosition } from "../../hooks/useSubmenuPosition";
import {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "../../ObjectMenuStyled";
import type { StyleIntentUpdater } from "../../ObjectMenuTypes";

type LinkMenuProps = {
	canvasState: CanvasControllerState;
	onStyleIntent: StyleIntentUpdater;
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
	canvasState,
	onStyleIntent,
	onSectionClose,
	onLinkFieldFocus,
}) => {
	const messages = useCanvasMessages();
	const menuItemRef = useRef<HTMLDivElement>(null);
	const isOpen = canvasState.objectMenuOpenId === LINK_SECTION_ID;
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		menuItemRef,
		isOpen,
	);

	const link = useSelectionStyle("link");
	const hasTextToLink = link.kind !== "none";
	const hasLink =
		isMixedSelectionValue(link) ||
		selectionValueOr(link, undefined) !== undefined;

	// Left open, the section would come back with the next character typed.
	useEffect(() => {
		if (isOpen && !hasTextToLink) {
			onSectionClose();
		}
	}, [isOpen, hasTextToLink, onSectionClose]);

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
							selection={canvasState.selection}
							isFocusRequested={canvasState.linkFieldFocusRequest !== null}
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
