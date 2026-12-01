import {
	CONNECTOR_LABEL_DEFAULTS,
	CONNECTOR_LABEL_TEXT_SLOT_ID,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import type { TextAlign } from "@jiscribe/doc/model/objects/types/text/TextAlign";
import {
	richTextLength,
	richTextMaxFontSize,
} from "@jiscribe/doc/rules/text/rich/richText";
import type { Point } from "@jiscribe/geometry";
import type React from "react";
import { memo, useMemo } from "react";

import {
	LABEL_BOX_CORNER_RADIUS,
	LabelBox,
	LabelTextBlock,
} from "./ConnectorLabelStyled";
import { LabelBackdropLayers } from "../../base/LabelBackdropLayers";
import { RichTextContent } from "../../base/TextOverlay/RichTextContent";
import { useDocumentSurface } from "../../DocumentSurfaceContext";
import { useFontsLoadedNonceContext } from "../../FontsLoadedNonceContext";
import { useIsTextLegible } from "../../useIsTextLegible";
import { useLabelBackdropLayers } from "../../useLabelBackdropLayers";
import { textSlotPart } from "../../utils/partAddress";
import { resolveAutoColor } from "../../utils/resolveAutoColor";
import { resolveLabelFill } from "../../utils/resolveLabelFill";
import {
	calcConnectorLabelRect,
	resolveConnectorLabelBox,
} from "../geometry/label/connectorLabelLayout";

type ConnectorLabelProps = {
	/** Parent connector id (placed in a data attribute so a hit can start editing). */
	id: string;
	/** Label anchor (world coordinates on the path). */
	anchor: Point;
	/** The label's text; the run form when parts of it are styled on their own. */
	text: RichText;
	fontColor?: string;
	fontFamily?: string;
	fontSize?: number;
	fontWeight?: string;
	fontStyle?: string;
	textDecoration?: string;
	/** Horizontal alignment of the lines inside the box; omitted centers them. */
	textAlign?: TextAlign;
	/**
	 * Background color. Omitted or auto knocks out the line in the page's color
	 * (resolveLabelFill), with the backdrops the label lies on painted over it
	 * (useLabelBackdropLayers, looked up under `id`).
	 */
	fill?: string;
	/** Border color. */
	stroke?: string;
	/** Border width (omitted/0 means no border). */
	strokeWidth?: number;
	/** Border style (solid / dashed / dotted). Defaults to solid when omitted. */
	strokeDashType?: string;
	disablePointerEvents?: boolean;
	/**
	 * True while the label is open in the editor, which lies over it and draws
	 * the text: the box alone is drawn (the minimum box for empty text), at any
	 * zoom, taking no pointer, and left out of image export. Default false.
	 */
	isEditing?: boolean;
};

const ConnectorLabelComponent: React.FC<ConnectorLabelProps> = ({
	id,
	anchor,
	text,
	fontColor,
	fontFamily = CONNECTOR_LABEL_DEFAULTS.fontFamily,
	fontSize = CONNECTOR_LABEL_DEFAULTS.fontSize,
	fontWeight = CONNECTOR_LABEL_DEFAULTS.fontWeight,
	fontStyle = CONNECTOR_LABEL_DEFAULTS.fontStyle,
	textDecoration = CONNECTOR_LABEL_DEFAULTS.textDecoration,
	textAlign = CONNECTOR_LABEL_DEFAULTS.textAlign,
	fill,
	stroke,
	strokeWidth = 0,
	strokeDashType = "solid",
	disablePointerEvents = false,
	isEditing = false,
}) => {
	// An invalidation signal, not an argument: the box was measured against
	// whatever face was loaded at the time, so a later arrival has to re-run this
	// even though nothing the callback reads has changed.
	const fontsLoadedNonce = useFontsLoadedNonceContext();
	const documentSurface = useDocumentSurface();
	// Memoized so dragging the connector (anchor changes every frame, text does not)
	// skips the per-line measureText.
	const labelBox = useMemo(
		() =>
			resolveConnectorLabelBox({
				text,
				fontFamily,
				fontSize,
				fontWeight,
				fontStyle,
				strokeWidth,
			}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[
			text,
			fontFamily,
			fontSize,
			fontWeight,
			fontStyle,
			strokeWidth,
			fontsLoadedNonce,
		],
	);
	const box = useMemo(
		() => calcConnectorLabelRect(anchor, labelBox),
		[anchor, labelBox],
	);
	const layers = useLabelBackdropLayers(id);

	// The editor over a label being edited shows at any zoom, and so does its box.
	const isLegible =
		useIsTextLegible(richTextMaxFontSize(text, fontSize)) || isEditing;

	if (richTextLength(text) === 0 && !isEditing) {
		return null;
	}

	// Resolve auto (theme-following) to the theme foreground (ink) (issue #38).
	const color = resolveAutoColor(fontColor, "ink");
	const knockout = resolveLabelFill(fill, documentSurface);
	const borderColor = resolveAutoColor(stroke, "ink");
	// On a backdrop, the knockout and the frames' fills are drawn in SVG under the
	// box, and the box itself lets them show through.
	const hasLayers = layers.length > 0;
	const display = isLegible ? undefined : "none";

	return (
		// While edited, export drops the box the editor lies on, as it drops the editor.
		<g data-canvas-export={isEditing ? "exclude" : undefined}>
			{hasLayers && (
				<LabelBackdropLayers
					box={box}
					layers={layers}
					cornerRadius={LABEL_BOX_CORNER_RADIUS}
					isShown={isLegible}
					knockout={knockout}
				/>
			)}
			<foreignObject
				x={box.x}
				y={box.y}
				width={box.width}
				height={box.height}
				// Treat as connector so a hit resolves to the parent connector.
				// data-part, the label's text slot addressed as a shape's slot is,
				// marks this as the label box (isConnectorLabelPart): a click picks
				// it, with a committed label only a double click here (not on the
				// bare line) starts editing, and a drag here moves the label along
				// the path.
				data-kind="connector"
				data-id={id}
				data-part={textSlotPart(CONNECTOR_LABEL_TEXT_SLOT_ID)}
				pointerEvents={disablePointerEvents || isEditing ? "none" : "auto"}
				display={display}
			>
				<LabelBox
					style={{
						color,
						fontSize,
						fontFamily,
						fontWeight,
						fontStyle,
						textDecoration,
						textAlign,
						background: hasLayers ? "transparent" : knockout,
						border:
							strokeWidth > 0
								? `${strokeWidth}px ${strokeDashType} ${borderColor}`
								: "none",
					}}
				>
					{isEditing ? null : (
						<LabelTextBlock>
							<RichTextContent text={text} />
						</LabelTextBlock>
					)}
				</LabelBox>
			</foreignObject>
		</g>
	);
};

/**
 * Renders a connector's label as a box centered on the given anchor on the
 * path, its lines aligned by `textAlign`. Returns null for text without characters, and hides the box (kept
 * mounted) while it is too small to read at the canvas's zoom (useIsTextLegible).
 * While the label is open in the editor (`isEditing`), the box is drawn for the
 * editor to lie on, the editor drawing the text.
 * An `"auto"` label lying on a frame's backdrop is painted under the box, in
 * SVG ahead of the foreignObject: the page's color, then the frames' fills
 * (LabelBackdropLayers), the box's own background left transparent.
 *
 * The DOM shape is load-bearing: `foreignObject > LabelBox > LabelTextBlock >
 * (text | one span per run)`. Image export reads the box and its typography
 * off the foreignObject's single child and the runs off that child's single
 * child (see connectorLabelToSvgGroup), and the gesture layer resolves hits
 * through the data attributes above.
 */
export const ConnectorLabel = memo(ConnectorLabelComponent);
