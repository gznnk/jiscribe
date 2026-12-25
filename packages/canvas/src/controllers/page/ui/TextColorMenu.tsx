import { useRef } from "react";

import { TextColorPanel } from "./PageControlsStyled";
import { TEXT_COLOR_MENU_ID } from "./pageMenuActions";
import { PAGE_TEXT_COLORS } from "./pageTextColors";
import { useCanvasMessages } from "../../../foundation/i18n/CanvasMessagesContext";
import { theme } from "../../../foundation/theme/themeTokens";
import {
	selectionMixedValues,
	selectionValueOr,
} from "../../style/SelectionValue";
import { FontColorIcon } from "../../ui/icons/FontColorIcon";
import { ColorSwatch } from "../../ui/menu/ObjectMenu/common/ObjectMenuColorPickerGrid/ObjectMenuColorPickerGridStyled";
import { ObjectMenuDropdownPanel } from "../../ui/menu/ObjectMenu/common/ObjectMenuDropdownPanel";
import { useSubmenuPosition } from "../../ui/menu/ObjectMenu/hooks/useSubmenuPosition";
import {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import { useSelectionStyle } from "../../ui/menu/SelectionStyleReaderContext";
import { setAction, toggleAction } from "../../utils/menuActions";

type TextColorMenuProps = { isOpen: boolean };

/**
 * The colors to write the selected text in, and before them the way back to the color of
 * the theme. The one the whole selection has is marked.
 */
export const TextColorMenu: React.FC<TextColorMenuProps> = ({ isOpen }) => {
	const messages = useCanvasMessages();
	const positionerRef = useRef<HTMLDivElement>(null);
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		positionerRef,
		isOpen,
	);
	const fontColor = useSelectionStyle("fontColor");
	/** What the swatches have in common; `undefined` is the color of the theme. */
	const buildSwatchProps = (color: string | undefined) => {
		const isSelected =
			fontColor.kind === "single" &&
			fontColor.value?.toLowerCase() === color?.toLowerCase();
		return {
			selected: isSelected,
			"aria-current": isSelected,
			swatchColor: color ?? theme.objectInk,
			"data-action": setAction("fontColor", color ?? ""),
		};
	};

	return (
		<ObjectMenuItemPositioner ref={positionerRef}>
			<ObjectMenuButton
				type="button"
				isActive={isOpen}
				data-action={toggleAction(TEXT_COLOR_MENU_ID)}
				title={messages.pageTextColor}
			>
				<FontColorIcon
					underlineColor={selectionValueOr(fontColor, theme.objectInk)}
					mixedColors={selectionMixedValues(fontColor)?.map(
						(color) => color ?? theme.objectInk,
					)}
					title={messages.pageTextColor}
				/>
			</ObjectMenuButton>
			{isOpen && (
				<ObjectMenuDropdownPanel
					ref={submenuRef}
					placement={placement}
					offsetX={offsetX}
				>
					<TextColorPanel>
						<ColorSwatch
							title={messages.pageTextColorAutomatic}
							{...buildSwatchProps(undefined)}
						/>
						{PAGE_TEXT_COLORS.map(({ value, name }) => (
							<ColorSwatch
								key={value}
								title={messages.colorNames[name] ?? name}
								{...buildSwatchProps(value)}
							/>
						))}
					</TextColorPanel>
				</ObjectMenuDropdownPanel>
			)}
		</ObjectMenuItemPositioner>
	);
};
