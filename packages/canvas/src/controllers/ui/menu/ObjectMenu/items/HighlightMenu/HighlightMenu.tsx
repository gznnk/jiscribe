import { memo, useRef } from "react";

import { HighlightMenuWrapper } from "./HighlightMenuStyled";
import { useCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { toggleAction } from "../../../../../gestures/handlers/menu/utils/menuActions";
import {
	selectionMixedValues,
	selectionValueOr,
} from "../../../../../style/SelectionValue";
import { HighlightIcon } from "../../../../icons/HighlightIcon";
import { HighlightSwatches } from "../../../common/HighlightSwatches";
import { useSelectionStyle } from "../../../SelectionStyleReaderContext";
import { ObjectMenuDropdownPanel } from "../../common/ObjectMenuDropdownPanel";
import { useCloseSectionWithoutText } from "../../hooks/useCloseSectionWithoutText";
import { useSubmenuPosition } from "../../hooks/useSubmenuPosition";
import {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "../../ObjectMenuStyled";

const SECTION_ID = "highlight";
const SWATCH_SIZE = 24;
/** What the icon paints for text with no highlight. */
const NO_HIGHLIGHT_COLOR = "transparent";

type HighlightMenuProps = {
	canvasState: CanvasControllerState;
	onSectionClose: () => void;
};

/**
 * Highlight menu: the colors to paint behind the selected text. Left out while the
 * selection has no text to paint behind.
 */
const HighlightMenuComponent: React.FC<HighlightMenuProps> = ({
	canvasState,
	onSectionClose,
}) => {
	const messages = useCanvasMessages();
	const menuItemRef = useRef<HTMLDivElement>(null);
	const isOpen = canvasState.objectMenuOpenId === SECTION_ID;
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		menuItemRef,
		isOpen,
	);

	const highlight = useSelectionStyle("highlight");
	const hasTextToHighlight = highlight.kind !== "none";
	useCloseSectionWithoutText(isOpen, hasTextToHighlight, onSectionClose);
	if (!hasTextToHighlight) {
		return null;
	}

	return (
		<ObjectMenuItemPositioner ref={menuItemRef}>
			<ObjectMenuButton
				isActive={isOpen}
				data-action={toggleAction(SECTION_ID)}
				title={messages.menuHighlight}
			>
				<HighlightIcon
					backgroundColor={selectionValueOr(highlight, NO_HIGHLIGHT_COLOR)}
					mixedColors={selectionMixedValues(highlight)?.map(
						(color) => color ?? NO_HIGHLIGHT_COLOR,
					)}
					title={messages.menuHighlight}
				/>
			</ObjectMenuButton>
			{isOpen && (
				<ObjectMenuDropdownPanel
					ref={submenuRef}
					placement={placement}
					offsetX={offsetX}
				>
					<HighlightMenuWrapper>
						<HighlightSwatches swatchSize={SWATCH_SIZE} />
					</HighlightMenuWrapper>
				</ObjectMenuDropdownPanel>
			)}
		</ObjectMenuItemPositioner>
	);
};

export const HighlightMenu = memo(HighlightMenuComponent);
