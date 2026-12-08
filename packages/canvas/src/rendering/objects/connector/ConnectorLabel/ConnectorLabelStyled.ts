import styled from "@emotion/styled";
import {
	TEXT_BOX_PADDING_X,
	TEXT_BOX_PADDING_Y,
} from "@jiscribe/doc/rules/text/block/textBoxPadding";
import { TEXT_LINE_HEIGHT } from "@jiscribe/doc/rules/text/layout/textLineHeight";

/** The label box's corner radius in world units, which the backdrop painted under it in SVG (ConnectorLabel) rounds by too. */
export const LABEL_BOX_CORNER_RADIUS = 2;

/**
 * The label body. Drawn horizontally over the line, with a background (knockout)
 * that hides the line to preserve readability. Dimensions based on text amount
 * are provided by the foreignObject, so here it expands to fill its content box.
 *
 * Per-instance values (background / border / color / font styles / text-align)
 * are passed via the `style` prop instead of emotion interpolation (see #131).
 * The padding and the border are this box's alone: the box is sized and
 * exported with one padding's inset (calcConnectorLabelBox,
 * connectorLabelToSvgGroup), so the block inside it adds none.
 */
export const LabelBox = styled.div`
	display: flex;
	width: 100%;
	height: 100%;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	padding: ${TEXT_BOX_PADDING_Y}px ${TEXT_BOX_PADDING_X}px;
	border-radius: ${LABEL_BOX_CORNER_RADIUS}px;
	line-height: ${TEXT_LINE_HEIGHT};
	white-space: pre-wrap;
	word-break: break-word;
	user-select: none;
	/* The box itself is the drag handle for label.position / label.offset. */
	cursor: move;
`;

/**
 * The one block the label's text is drawn in, inside the flex LabelBox: it keeps
 * a text styled in runs on one line of inline content (each run a flex item
 * otherwise) and spans the box so the inherited `text-align` places the lines.
 * Its typography and alignment it inherits from LabelBox; it has no padding of its own.
 */
export const LabelTextBlock = styled.div`
	width: 100%;
`;
