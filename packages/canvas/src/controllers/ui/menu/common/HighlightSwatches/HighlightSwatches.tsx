import { memo } from "react";

import { HighlightSwatchesRoot } from "./HighlightSwatchesStyled";
import { useCanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesContext";
import { setAction } from "../../../../gestures/handlers/menu/utils/menuActions";
import { HIGHLIGHT_PRESET_COLORS } from "../../../../style/highlightPresetColors";
import { ColorSwatch } from "../../ObjectMenu/common/ObjectMenuColorPickerGrid/ObjectMenuColorPickerGridStyled";
import { useSelectionStyle } from "../../SelectionStyleReaderContext";

type HighlightSwatchesProps = {
	/** Diameter of a swatch in px; the seven share one line. */
	swatchSize: number;
};

/**
 * The colors to highlight the selected text with, and the way to take the highlight
 * off, on one line. The one the whole selection is on is marked; none is while the
 * selection disagrees, or carries a color that is not offered here.
 *
 * Reads the selection's highlight itself (useSelectionStyle), and each swatch
 * carries only a `set:` action, so it is rendered inside the ObjectMenu or the
 * properties sidebar.
 */
const HighlightSwatchesComponent: React.FC<HighlightSwatchesProps> = ({
	swatchSize,
}) => {
	const messages = useCanvasMessages();
	const highlight = useSelectionStyle("highlight");
	/** What the swatches have in common, given the highlight one writes; `undefined` takes it off. */
	const buildSwatchProps = (color: string | undefined) => {
		const isSelected =
			highlight.kind === "single" &&
			highlight.value?.toLowerCase() === color?.toLowerCase();
		return {
			selected: isSelected,
			"aria-current": isSelected,
			style: { width: swatchSize, height: swatchSize },
			"data-action": setAction("highlight", color ?? ""),
		};
	};

	return (
		<HighlightSwatchesRoot>
			{HIGHLIGHT_PRESET_COLORS.map((preset) => (
				<ColorSwatch
					key={preset.value}
					swatchColor={preset.value}
					title={messages.colorNames[preset.name] ?? preset.name}
					{...buildSwatchProps(preset.value)}
				/>
			))}
			<ColorSwatch
				swatchColor="transparent"
				title={messages.menuNoHighlight}
				{...buildSwatchProps(undefined)}
			/>
		</HighlightSwatchesRoot>
	);
};

export const HighlightSwatches = memo(HighlightSwatchesComponent);
