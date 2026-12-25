import { DEFAULT_FONT_FAMILY, TEXT_STYLE_FALLBACK } from "@jiscribe/doc";
import { memo } from "react";

import type { BuiltinItemProps } from "./BuiltinItemProps";
import { useCanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesContext";
import { isSelectionTextBlock } from "../../../../commands/shape/ToggleTextLayoutCommand";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { readSelectionKey } from "../../../../selection/readers/readSelectionKey";
import {
	isMixedSelectionValue,
	selectionMixedValues,
	selectionValueOr,
	selectionValueOrFirst,
} from "../../../../style/SelectionValue";
import { commandAction, setAction } from "../../../../utils/menuActions";
import { AlignBottomIcon } from "../../../icons/AlignBottomIcon";
import { AlignCenterIcon } from "../../../icons/AlignCenterIcon";
import { AlignLeftIcon } from "../../../icons/AlignLeftIcon";
import { AlignMiddleIcon } from "../../../icons/AlignMiddleIcon";
import { AlignRightIcon } from "../../../icons/AlignRightIcon";
import { AlignTopIcon } from "../../../icons/AlignTopIcon";
import { BoldIcon } from "../../../icons/BoldIcon";
import { CodeIcon } from "../../../icons/CodeIcon";
import { ItalicIcon } from "../../../icons/ItalicIcon";
import { StrikethroughIcon } from "../../../icons/StrikethroughIcon";
import { UnderlineIcon } from "../../../icons/UnderlineIcon";
import { HighlightSwatches } from "../../common/HighlightSwatches";
import { LinkField } from "../../common/LinkField";
import {
	useSelectedTextAlign,
	useSelectedVerticalAlign,
} from "../../hooks/useSelectedAlign";
import { useTextFormatToggles } from "../../hooks/useTextFormatToggles";
import {
	ObjectMenuFontFamilyList,
	usePreviewFonts,
} from "../../ObjectMenu/common/ObjectMenuFontFamilyList";
import type { StyleIntentUpdater } from "../../ObjectMenu/ObjectMenuTypes";
import { useSelectionStyle } from "../../SelectionStyleReaderContext";
import { PropertyCheckbox } from "../common/PropertyCheckbox";
import { PropertyColorField } from "../common/PropertyColorField";
import { PropertyDropdownTriggerLabel } from "../common/PropertyControlsStyled";
import { PropertyDropdownField } from "../common/PropertyDropdownField";
import { PropertyNumberField } from "../common/PropertyNumberField";
import { PropertyRow } from "../common/PropertyRow";
import { PropertySegmentedControl } from "../common/PropertySegmentedControl";
import { resolveFontFamilyLabel } from "../utils/resolveFontFamilyLabel";

const MIN_FONT_SIZE = 1;
const MAX_FONT_SIZE = 999;

/** The face the selected text is drawn in, picked from the shipped set. */
const FontFamilyItemComponent: React.FC = () => {
	const messages = useCanvasMessages();
	usePreviewFonts(messages);
	const selectionFontFamily = useSelectionStyle("fontFamily");
	// An unset family draws in the default one, so that is the entry to mark active.
	const fontFamily = selectionValueOr(selectionFontFamily, DEFAULT_FONT_FAMILY);
	const isMixed = isMixedSelectionValue(selectionFontFamily);

	return (
		<PropertyRow label={messages.menuFontFamily}>
			<PropertyDropdownField
				title={messages.menuFontFamily}
				isMixed={isMixed}
				preview={
					<PropertyDropdownTriggerLabel style={{ fontFamily }}>
						{resolveFontFamilyLabel(fontFamily, messages)}
					</PropertyDropdownTriggerLabel>
				}
			>
				<ObjectMenuFontFamilyList
					activeFontFamily={isMixed ? undefined : fontFamily}
				/>
			</PropertyDropdownField>
		</PropertyRow>
	);
};

export const FontFamilyItem = memo(FontFamilyItemComponent);

/** How large the selected text is drawn. */
const FontSizeItemComponent: React.FC<
	Pick<BuiltinItemProps, "onStyleIntent">
> = ({ onStyleIntent }) => {
	const messages = useCanvasMessages();
	const fontSize = useSelectionStyle("fontSize");

	return (
		<PropertyRow label={messages.propertyPanelRowSize}>
			<PropertyNumberField
				value={selectionValueOrFirst(fontSize, TEXT_STYLE_FALLBACK.fontSize)}
				isMixed={isMixedSelectionValue(fontSize)}
				min={MIN_FONT_SIZE}
				max={MAX_FONT_SIZE}
				ariaLabel={messages.menuFontSize}
				testId="property-field:fontSize"
				onUpdate={(value, commit, coalesceHistory) =>
					onStyleIntent(
						{ kind: "fontSize", size: value },
						commit,
						coalesceHistory,
					)
				}
			/>
		</PropertyRow>
	);
};

export const FontSizeItem = memo(FontSizeItemComponent);

/** The ink the selected text is drawn in. */
const FontColorItemComponent: React.FC<
	Pick<BuiltinItemProps, "onStyleIntent">
> = ({ onStyleIntent }) => {
	const messages = useCanvasMessages();
	const fontColor = useSelectionStyle("fontColor");

	return (
		<PropertyRow label={messages.propertyPanelRowColor}>
			<PropertyColorField
				value={selectionValueOr(fontColor, TEXT_STYLE_FALLBACK.fontColor)}
				mixedValues={selectionMixedValues(fontColor)?.map(
					(mixedColor) => mixedColor ?? TEXT_STYLE_FALLBACK.fontColor,
				)}
				property="fontColor"
				role="ink"
				title={messages.menuFontColor}
				onStyleIntent={onStyleIntent}
			/>
		</PropertyRow>
	);
};

export const FontColorItem = memo(FontColorItemComponent);

/** Diameter that fits the highlight's swatches in the control column, on one line. */
const HIGHLIGHT_SWATCH_SIZE = 20;

/**
 * What of the controller state the link field needs besides the selection's style,
 * picked out so that the row holds still through a drag (see BuiltinItemProps).
 */
type TextFormatItemProps = {
	/** The selection whose link the field states. */
	selection: CanvasSelection;
	/** Whether the link field is to take the focus (`linkFieldFocusRequest`). */
	isLinkFieldFocusRequested: boolean;
	onStyleIntent: StyleIntentUpdater;
	/** The link field has taken the focus it was asked to (LINK_FIELD_FOCUSED). */
	onLinkFieldFocus: () => void;
};

/**
 * The formats, the highlight and the link of the selected text, a row each. A
 * format's button runs its command, the one the keyboard shortcut runs too (see
 * useTextFormatToggles). A button or a row nothing selected answers for is left
 * out: a source-language body takes none of them, and the inline code, the
 * highlight and the link need text to be put on.
 */
const TextFormatItemComponent: React.FC<TextFormatItemProps> = ({
	selection,
	isLinkFieldFocusRequested,
	onStyleIntent,
	onLinkFieldFocus,
}) => {
	const messages = useCanvasMessages();
	const toggles = useTextFormatToggles();
	const highlight = useSelectionStyle("highlight");
	const link = useSelectionStyle("link");
	const options = [
		{
			id: "bold",
			toggle: toggles.bold,
			title: messages.menuBold,
			content: <BoldIcon title={messages.menuBold} />,
		},
		{
			id: "italic",
			toggle: toggles.italic,
			title: messages.menuItalic,
			content: <ItalicIcon title={messages.menuItalic} />,
		},
		{
			id: "underline",
			toggle: toggles.underline,
			title: messages.menuUnderline,
			content: <UnderlineIcon title={messages.menuUnderline} />,
		},
		{
			id: "strikethrough",
			toggle: toggles.strikethrough,
			title: messages.menuStrikethrough,
			content: <StrikethroughIcon title={messages.menuStrikethrough} />,
		},
		{
			id: "code",
			toggle: toggles.code,
			title: messages.menuCode,
			content: <CodeIcon title={messages.menuCode} />,
		},
	].filter(({ toggle }) => toggle.isAnswered);

	return (
		<>
			{options.length > 0 && (
				<PropertyRow label={messages.propertyPanelRowStyle}>
					<PropertySegmentedControl
						options={options.map(({ id, toggle, title, content }) => ({
							id,
							action: toggle.action,
							title,
							content,
							isActive: toggle.isActive,
						}))}
					/>
				</PropertyRow>
			)}
			{highlight.kind !== "none" && (
				<PropertyRow label={messages.menuHighlight}>
					<HighlightSwatches swatchSize={HIGHLIGHT_SWATCH_SIZE} />
				</PropertyRow>
			)}
			{link.kind !== "none" && (
				<PropertyRow label={messages.menuLink}>
					<LinkField
						selectionKey={readSelectionKey(selection)}
						isFocusRequested={isLinkFieldFocusRequested}
						onFocused={onLinkFieldFocus}
						onStyleIntent={onStyleIntent}
					/>
				</PropertyRow>
			)}
		</>
	);
};

export const TextFormatItem = memo(TextFormatItemComponent);

/** Where the text sits across the width of its region. */
const TextAlignItemComponent: React.FC = () => {
	const messages = useCanvasMessages();
	const textAlign = useSelectedTextAlign();

	return (
		<PropertyRow label={messages.propertyPanelRowHorizontal}>
			<PropertySegmentedControl
				isMixed={textAlign.isMixed}
				options={[
					{
						id: "left",
						action: setAction("textAlign", "left"),
						title: messages.menuAlignLeft,
						content: <AlignLeftIcon />,
						isActive: textAlign.value === "left",
					},
					{
						id: "center",
						action: setAction("textAlign", "center"),
						title: messages.menuAlignCenter,
						content: <AlignCenterIcon />,
						isActive: textAlign.value === "center",
					},
					{
						id: "right",
						action: setAction("textAlign", "right"),
						title: messages.menuAlignRight,
						content: <AlignRightIcon />,
						isActive: textAlign.value === "right",
					},
				]}
			/>
		</PropertyRow>
	);
};

export const TextAlignItem = memo(TextAlignItemComponent);

/** Where the text sits down the height of its region. */
const VerticalAlignItemComponent: React.FC = () => {
	const messages = useCanvasMessages();
	const verticalAlign = useSelectedVerticalAlign();

	return (
		<PropertyRow label={messages.propertyPanelRowVertical}>
			<PropertySegmentedControl
				isMixed={verticalAlign.isMixed}
				options={[
					{
						id: "top",
						action: setAction("verticalAlign", "top"),
						title: messages.menuAlignTop,
						content: <AlignTopIcon />,
						isActive: verticalAlign.value === "top",
					},
					{
						id: "middle",
						action: setAction("verticalAlign", "middle"),
						title: messages.menuAlignMiddle,
						content: <AlignMiddleIcon />,
						isActive: verticalAlign.value === "middle",
					},
					{
						id: "bottom",
						action: setAction("verticalAlign", "bottom"),
						title: messages.menuAlignBottom,
						content: <AlignBottomIcon />,
						isActive: verticalAlign.value === "bottom",
					},
				]}
			/>
		</PropertyRow>
	);
};

export const VerticalAlignItem = memo(VerticalAlignItemComponent);

/**
 * Whether a text keeps a width the text wraps in, or one measured from the text.
 * Lit when every text in the selection already wraps in a width of its own (see
 * `isSelectionTextBlock`).
 */
const TextLayoutItemComponent: React.FC<BuiltinItemProps> = ({
	canvasState,
}) => {
	const messages = useCanvasMessages();
	const isBlock = isSelectionTextBlock(canvasState);

	return (
		<PropertyCheckbox
			isOn={isBlock}
			action={commandAction("toggleTextLayout")}
			label={messages.menuWrapTextInWidth}
			title={
				isBlock ? messages.menuFitWidthToText : messages.menuWrapTextInWidth
			}
		/>
	);
};

export const TextLayoutItem = memo(TextLayoutItemComponent);

/**
 * Which box the text is placed on: the region the shape's own outline leaves
 * clear, or its whole height. Two named segments rather than a switch, so both
 * choices are in view and the one in force is the lit one; a selection whose
 * switchable shapes disagree lights neither, and one holding nothing the switch
 * moves reports no value at all (textVerticalBasisEntry).
 */
const TextVerticalBasisItemComponent: React.FC = () => {
	const messages = useCanvasMessages();
	const selectionBasis = useSelectionStyle("textVerticalBasis");
	const basis = selectionValueOr(selectionBasis, "region");

	return (
		<PropertyRow label={messages.propertyPanelRowTextBasis}>
			<PropertySegmentedControl
				isMixed={isMixedSelectionValue(selectionBasis)}
				options={[
					{
						id: "region",
						action: setAction("textVerticalBasis", "region"),
						title: messages.menuTextBasisRegion,
						content: messages.propertyPanelTextBasisRegion,
						isActive: basis === "region",
					},
					{
						id: "frame",
						action: setAction("textVerticalBasis", "frame"),
						title: messages.menuTextBasisFrame,
						content: messages.propertyPanelTextBasisFrame,
						isActive: basis === "frame",
					},
				]}
			/>
		</PropertyRow>
	);
};

export const TextVerticalBasisItem = memo(TextVerticalBasisItemComponent);
