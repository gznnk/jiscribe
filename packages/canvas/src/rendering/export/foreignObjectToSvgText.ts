/**
 * Converts foreignObject (HTML text) into native SVG `<text>`.
 *
 * Markdown renderers such as GitHub sanitize foreignObject away, so at export
 * time text is replaced with `<text>`/`<tspan>`, producing an SVG that renders
 * everywhere.
 *
 * The SVG export converts every foreignObject. The PNG export converts all but
 * those marked `data-canvas-export="html"` (Markdown), which it keeps as HTML
 * (see bakeHtmlOverlayStyles). Where Markdown does come through here, it is
 * flattened to plain text (`innerText`); tables, lists and the like are lost.
 *
 * Two DOM shapes are converted, each by its own entry point: text overlays
 * (`foreignObject > wrapper > content`, the TextOverlayFrame contract) and
 * connector labels (`foreignObject > LabelBox`, which also paints a background
 * and border).
 */

import type {
	TextRun,
	TextRunMarks,
	VerticalAlign,
	VisualLine,
	TextMeasureFont,
} from "@jiscribe/doc";
import {
	VerticalAligns,
	isSpaceCharacter,
	isTextLinkUrl,
	layoutVisualLines,
	richTextToPlain,
	sliceRichText,
} from "@jiscribe/doc";

import { borderStyleToDasharray } from "./borderStyleToDasharray";
import { toSvgFill } from "./toSvgFill";
import { isTransparentColor } from "../../foundation/color/isTransparentColor";
import { isConnectorLabelPart } from "../objects/connector/ConnectorLabel/isConnectorLabelPart";
import {
	INLINE_CODE_CORNER_RADIUS,
	TEXT_LINK_TARGET_ATTRIBUTES,
} from "../objects/utils/resolveTextRunCss";
import { verticalAlignToAlignItems } from "../objects/utils/verticalAlignToAlignItems";

const SVG_NS = "http://www.w3.org/2000/svg";
const XML_NS = "http://www.w3.org/XML/1998/namespace";

/**
 * The vertical alignment a flex box's `align-items` stands for: the inverse of
 * what the canvas draws a text box with (verticalAlignToAlignItems).
 *
 * @throws for a value that table does not write
 */
const toVerticalAlign = (alignItems: string): VerticalAlign => {
	for (const verticalAlign of VerticalAligns) {
		if (verticalAlignToAlignItems[verticalAlign] === alignItems) {
			return verticalAlign;
		}
	}
	throw new Error(
		`Cannot export a text box whose align-items is "${alignItems}": expected one of the values verticalAlignToAlignItems writes`,
	);
};

/** text-align → SVG text-anchor mapping. */
const toTextAnchor = (textAlign: string): "start" | "middle" | "end" => {
	if (textAlign === "left") {
		return "start";
	}
	if (textAlign === "right") {
		return "end";
	}
	return "middle";
};

const parsePxOr = (value: string, fallback: number): number => {
	const parsed = Number.parseFloat(value);
	return Number.isFinite(parsed) ? parsed : fallback;
};

/** Geometry attributes of the cloned foreignObject (parent user units). */
type ForeignObjectGeometry = {
	x: number;
	y: number;
	width: number;
	height: number;
	transform: string | null;
};

const readForeignObjectGeometry = (
	clonedForeignObject: Element,
): ForeignObjectGeometry => ({
	x: parsePxOr(clonedForeignObject.getAttribute("x") ?? "0", 0),
	y: parsePxOr(clonedForeignObject.getAttribute("y") ?? "0", 0),
	width: parsePxOr(clonedForeignObject.getAttribute("width") ?? "0", 0),
	height: parsePxOr(clonedForeignObject.getAttribute("height") ?? "0", 0),
	transform: clonedForeignObject.getAttribute("transform"),
});

/**
 * The marks a run is drawn with, in the fields of the run itself, which is what
 * cutting it into lines (sliceRichText) carries over. Its ground is `highlight`
 * whichever mark painted it: the color is the one drawn, and `code` then stands for
 * the rounded corners alone.
 */
const readRunMarks = (
	runElement: Element,
	style: CSSStyleDeclaration,
): TextRunMarks => {
	const firstChild = runElement.firstElementChild;
	const href =
		firstChild?.tagName === "A" ? firstChild.getAttribute("href") : null;
	return {
		...(href !== null && { link: href }),
		...(!isTransparentColor(style.backgroundColor) && {
			highlight: style.backgroundColor,
		}),
		...(parsePxOr(style.borderTopLeftRadius, 0) > 0 && { code: true }),
	};
};

/**
 * The runs the drawn text is split into: one per `<span>` the overlay emits for a
 * body styled per range (RichTextContent), and a single unstyled run for a body
 * that is not — which is the shape of every text this used to handle.
 *
 * @param contentElement - The element holding the text (the TextOverlayFrame content box)
 * @returns The runs in drawing order, each carrying only what it overrides or is
 *   marked with
 */
const readTextRuns = (contentElement: Element): TextRun[] => {
	const runs: TextRun[] = [];
	for (const node of Array.from(contentElement.childNodes)) {
		const text = (node.textContent ?? "").replace(/\u00a0/g, " ");
		if (text === "") {
			continue;
		}
		if (node.nodeType !== Node.ELEMENT_NODE) {
			runs.push({ text });
			continue;
		}
		const element = node as Element;
		const style = getComputedStyle(element);
		runs.push({
			text,
			fontColor: style.color || undefined,
			fontSize: parsePxOr(style.fontSize, 16),
			fontFamily: style.fontFamily || undefined,
			fontWeight: style.fontWeight || undefined,
			fontStyle: style.fontStyle || undefined,
			textDecoration: style.textDecorationLine || undefined,
			// Not off the block a Markdown body is flattened from, which is no run.
			...(element.tagName === "SPAN" && readRunMarks(element, style)),
		});
	}
	return runs;
};

/** Rendered text of an element, with nbsp normalized. Null when blank. */
const readRenderedText = (element: Element): string | null => {
	const content = (
		(element as HTMLElement).innerText ??
		element.textContent ??
		""
	).replace(/\u00a0/g, " ");
	return content.trim() === "" ? null : content;
};

/** Text painting parameters resolved from a computed style. */
type SvgTextStyle = {
	fontSize: number;
	fontFamily: string;
	fontWeight: string;
	fontStyle: string;
	/** CSS text-decoration-line, already reduced to the line keywords ("none" when undecorated). */
	textDecoration: string;
	fill: string;
	/** Line box height in user units. */
	lineHeight: number;
	/** Horizontal alignment inside the box. */
	anchor: "start" | "middle" | "end";
	/** Vertical placement of the text block inside the box. */
	placement: VerticalAlign;
};

/**
 * @param textStyle - Computed style of the element holding the text
 * @param placement - Where the flex box laying that element out puts the text
 *   block vertically (it may be the same element)
 */
const readSvgTextStyle = (
	textStyle: CSSStyleDeclaration,
	placement: VerticalAlign,
): SvgTextStyle => {
	const fontSize = parsePxOr(textStyle.fontSize, 16);
	return {
		fontSize,
		fontFamily: textStyle.fontFamily || "sans-serif",
		fontWeight: textStyle.fontWeight || "normal",
		fontStyle: textStyle.fontStyle || "normal",
		// The `textDecoration` shorthand also computes style/color/thickness
		// ("none solid rgb(0, 0, 0)"), which SVG's text-decoration cannot take.
		textDecoration: textStyle.textDecorationLine || "none",
		fill: textStyle.color || "#000000",
		lineHeight: parsePxOr(textStyle.lineHeight, fontSize * 1.5),
		anchor: toTextAnchor(textStyle.textAlign),
		placement,
	};
};

/** The area text is laid out in: the box, minus the insets around its content. */
type TextLayoutBox = {
	x: number;
	y: number;
	width: number;
	height: number;
	/** Distance from the left/right box edge to the content area (padding + border). */
	insetX: number;
	/** Distance from the top/bottom box edge to the content area (padding + border). */
	insetY: number;
};

/** The pieces one line is drawn in, cut out of the whole text's runs. */
const lineRuns = (runs: TextRun[], start: number, end: number): TextRun[] => {
	const sliced = sliceRichText(runs, start, end);
	return typeof sliced === "string" ? [{ text: sliced }] : sliced;
};

/**
 * Where the part of a line that is drawn ends. A line cut by a wrap ends in the
 * spaces the break fell behind, which `pre-wrap` hangs past the edge: they take
 * no part in the alignment, so the exported line leaves them out. A line ended
 * by a newline or by the text itself keeps its spaces, as the drawn one does.
 */
const drawnLineEnd = (plain: string, line: VisualLine): number => {
	const isCutByWrap = line.end < plain.length && plain[line.end] !== "\n";
	if (!isCutByWrap) {
		return line.end;
	}
	let end = line.end;
	while (end > line.start && isSpaceCharacter(plain[end - 1])) {
		end -= 1;
	}
	return end;
};

/** The CSS font shorthand, whose order (style → weight → size → family) is fixed: a mis-ordered value is dropped and leaves the context's previous font in place. */
const fontShorthand = (font: TextMeasureFont): string =>
	`${font.fontStyle ?? "normal"} ${font.fontWeight} ${font.fontSize}px ${font.fontFamily}`;

/**
 * The decoration lines a run is drawn with. CSS draws the box's lines through
 * every descendant, and a run can add lines but not take them away, so the
 * run's lines are added to the box's. A run's span computes
 * to "none" when it sets nothing (text-decoration-line is not inherited), which
 * this reads as adding nothing.
 */
const mergeDecorationLines = (
	baseLines: string,
	runLines: string | undefined,
): string => {
	const lines = new Set(
		[...baseLines.split(/\s+/), ...(runLines ?? "").split(/\s+/)].filter(
			(line) => line !== "" && line !== "none",
		),
	);
	return lines.size === 0 ? "none" : [...lines].join(" ");
};

/**
 * The typography a run is drawn with: the box's, with the run's own overrides on
 * top, and a link's underline beside whichever lines the two draw.
 */
const resolveRunStyle = (run: TextRun, base: SvgTextStyle): SvgTextStyle => ({
	...base,
	fontSize: run.fontSize ?? base.fontSize,
	fontFamily: run.fontFamily ?? base.fontFamily,
	fontWeight: run.fontWeight ?? base.fontWeight,
	fontStyle: run.fontStyle ?? base.fontStyle,
	textDecoration: mergeDecorationLines(
		mergeDecorationLines(base.textDecoration, run.textDecoration),
		run.link === undefined ? undefined : "underline",
	),
	fill: run.fontColor ?? base.fill,
});

/** The attributes a run needs of its own: the ones it does not inherit from the `<text>`. */
const RUN_ATTRIBUTES = [
	["fill", (style: SvgTextStyle) => style.fill],
	["font-family", (style: SvgTextStyle) => style.fontFamily],
	["font-size", (style: SvgTextStyle) => String(style.fontSize)],
	["font-weight", (style: SvgTextStyle) => style.fontWeight],
	["font-style", (style: SvgTextStyle) => style.fontStyle],
	["text-decoration", (style: SvgTextStyle) => style.textDecoration],
] as const;

/** Writes the attributes a run does not inherit from the `<text>` onto its `<tspan>`. */
const setRunAttributes = (
	tspan: SVGTSpanElement,
	run: TextRun,
	base: SvgTextStyle,
): void => {
	const runStyle = resolveRunStyle(run, base);
	for (const [name, read] of RUN_ATTRIBUTES) {
		if (read(runStyle) !== read(base)) {
			tspan.setAttribute(name, read(runStyle));
		}
	}
};

/** One run's own `<tspan>`, inside an `<a>` where the run links somewhere that may be opened. */
const createRunNode = (run: TextRun, base: SvgTextStyle): SVGElement => {
	const runSpan = document.createElementNS(SVG_NS, "tspan");
	setRunAttributes(runSpan, run, base);
	runSpan.textContent = run.text;
	if (!isTextLinkUrl(run.link)) {
		return runSpan;
	}
	const anchor = document.createElementNS(SVG_NS, "a");
	anchor.setAttribute("href", run.link);
	for (const [name, value] of Object.entries(TEXT_LINK_TARGET_ATTRIBUTES)) {
		anchor.setAttribute(name, value);
	}
	anchor.appendChild(runSpan);
	return anchor;
};

/** Where a run's ground is drawn, in the coordinates of the `<text>` it goes behind. */
type GroundRect = { x: number; y: number; width: number; height: number };

/** The `<rect>` a highlight or inline code is drawn on. */
const createGroundRect = (
	{ x, y, width, height }: GroundRect,
	color: string,
	isCode: boolean,
): SVGRectElement => {
	const rect = document.createElementNS(SVG_NS, "rect");
	rect.setAttribute("x", String(x));
	rect.setAttribute("y", String(y));
	rect.setAttribute("width", String(width));
	rect.setAttribute("height", String(height));
	if (isCode) {
		rect.setAttribute("rx", String(INLINE_CODE_CORNER_RADIUS));
		rect.setAttribute("ry", String(INLINE_CODE_CORNER_RADIUS));
	}
	const { fill, fillOpacity } = toSvgFill(color);
	rect.setAttribute("fill", fill);
	if (fillOpacity !== undefined) {
		rect.setAttribute("fill-opacity", String(fillOpacity));
	}
	return rect;
};

/**
 * Builds the `<text>` reproducing the HTML text of a box, and the `<rect>`s its
 * highlights and inline code are drawn on: one per run and line, as tall as the
 * run's font (its ascent and descent) rather than the line, which is what CSS
 * paints an inline background on.
 *
 * The lines come from the same layout the canvas draws with
 * (layoutVisualLines), so an exported line breaks where the drawn one does, and
 * a body styled per range is measured run by run. Each line is one `<tspan>`
 * placed at its baseline and pinned to the width that layout measured (see the
 * textLength note below); a line that mixes typography or has a link in it holds
 * one nested `<tspan>` per run, carrying only what that run does not inherit, a
 * link's inside an `<a>`.
 *
 * Baseline math follows the CSS inline layout model: each line box is
 * `line-height` tall, the font's content box (ascent + descent) is centered
 * in it by half-leading, and the baseline sits at
 * `halfLeading + ascent` from the line box top. Using the real font metrics
 * from TextMetrics (instead of an approximation like `0.8 * fontSize`) keeps
 * the exported text vertically aligned with the on-screen rendering.
 *
 * @returns The elements in painting order, the `<text>` last
 */
const createSvgText = (
	runs: TextRun[],
	style: SvgTextStyle,
	box: TextLayoutBox,
	measureContext: CanvasRenderingContext2D,
): SVGElement[] => {
	const innerWidth = Math.max(0, box.width - box.insetX * 2);
	const baseFont: TextMeasureFont = {
		fontSize: style.fontSize,
		fontFamily: style.fontFamily,
		fontWeight: style.fontWeight,
		fontStyle: style.fontStyle,
	};
	const lines = layoutVisualLines(runs, baseFont, innerWidth);

	// The box's line-height is unitless (TEXT_LINE_HEIGHT), so a run drawn larger
	// takes a proportionally taller line box. The ratio is taken off the computed
	// style rather than the constant, so a box that sets its own line-height —
	// the connector label — still exports as it is drawn.
	const lineHeightRatio = style.lineHeight / style.fontSize;

	/**
	 * Real metrics of a run's font. fontBoundingBox* is supported by all modern
	 * browsers; the fallback approximates a typical Latin font.
	 */
	const measureFontBox = (
		run: TextRun,
		fontSize: number,
	): { ascent: number; descent: number } => {
		measureContext.font = fontShorthand({
			...resolveRunStyle(run, style),
			fontSize,
		});
		const metrics = measureContext.measureText("Mg");
		return {
			ascent: metrics.fontBoundingBoxAscent ?? fontSize * 0.8,
			descent: metrics.fontBoundingBoxDescent ?? fontSize * 0.2,
		};
	};

	/** Line box height and baseline offset, from the tallest font drawn on the line. */
	const measureLineBox = (
		pieces: TextRun[],
	): { height: number; baseline: number } => {
		const tallest = pieces.reduce(
			(largest, piece) => Math.max(largest, piece.fontSize ?? style.fontSize),
			style.fontSize,
		);
		const font = pieces.find((piece) => piece.fontSize === tallest) ?? {
			text: "",
		};
		const { ascent, descent } = measureFontBox(font, tallest);
		const height = tallest * lineHeightRatio;
		// CSS centers the font's content box inside the line box (half-leading)
		return { height, baseline: (height - (ascent + descent)) / 2 + ascent };
	};

	const plain = richTextToPlain(runs);
	const lineBoxes = lines.map((line) => {
		const drawnEnd = drawnLineEnd(plain, line);
		const pieces = lineRuns(runs, line.start, drawnEnd);
		// Measured whole rather than by taking the spaces' width off the line's,
		// for the reason layoutVisualLines measures every stretch whole.
		const width =
			drawnEnd === line.end
				? line.width
				: layoutVisualLines(pieces, baseFont)[0].width;
		// The line box is the whole line's: a hanging space still sets its height, and
		// is still drawn on its run's ground.
		const linePieces = lineRuns(runs, line.start, line.end);
		return { pieces, linePieces, width, ...measureLineBox(linePieces) };
	});

	// x: anchor reference position (left / center / right)
	const leftX = box.x + box.insetX;
	const centerX = box.x + box.width / 2;
	const rightX = box.x + box.width - box.insetX;
	const anchorX = { start: leftX, middle: centerX, end: rightX }[style.anchor];

	// y: top of the text block according to the vertical placement. Flex
	// centers the overflowing block too (it spills equally on both sides),
	// so the middle case is intentionally not clamped at the padding edge.
	const blockHeight = lineBoxes.reduce((total, line) => total + line.height, 0);
	const blockTop = {
		top: box.y + box.insetY,
		middle: box.y + (box.height - blockHeight) / 2,
		bottom: box.y + box.height - box.insetY - blockHeight,
	}[style.placement];

	const textElement = document.createElementNS(SVG_NS, "text");
	textElement.setAttribute("fill", style.fill);
	textElement.setAttribute("font-family", style.fontFamily);
	textElement.setAttribute("font-size", String(style.fontSize));
	textElement.setAttribute("font-weight", style.fontWeight);
	textElement.setAttribute("font-style", style.fontStyle);
	textElement.setAttribute("text-decoration", style.textDecoration);
	textElement.setAttribute("text-anchor", style.anchor);
	// The box is drawn under `white-space: pre-wrap` and each line's pinned width
	// counts the spaces it draws. SVG's default drops the spaces a line opens or
	// ends with and folds a run of them into one, and textLength would then
	// stretch the glyphs left over across the width the dropped spaces took.
	textElement.setAttributeNS(XML_NS, "xml:space", "preserve");

	/** The grounds of one line's runs, left to right, cut off at the box's right edge as the overlay cuts them. */
	const createLineGrounds = (
		line: (typeof lineBoxes)[number],
		baselineY: number,
	): SVGRectElement[] => {
		if (line.linePieces.every((piece) => piece.highlight === undefined)) {
			return [];
		}
		const boxRight = box.x + box.width;
		const grounds: SVGRectElement[] = [];
		let x = {
			start: leftX,
			middle: centerX - line.width / 2,
			end: rightX - line.width,
		}[style.anchor];
		for (const piece of line.linePieces) {
			const pieceWidth = layoutVisualLines([piece], baseFont)[0].width;
			const width = Math.min(x + pieceWidth, boxRight) - x;
			if (piece.highlight !== undefined && width > 0) {
				const { ascent, descent } = measureFontBox(
					piece,
					piece.fontSize ?? style.fontSize,
				);
				grounds.push(
					createGroundRect(
						{ x, y: baselineY - ascent, width, height: ascent + descent },
						piece.highlight,
						piece.code === true,
					),
				);
			}
			x += pieceWidth;
		}
		return grounds;
	};

	const groundRects: SVGRectElement[] = [];
	let lineTop = blockTop;
	for (const line of lineBoxes) {
		const tspan = document.createElementNS(SVG_NS, "tspan");
		const baselineY = lineTop + line.baseline;
		tspan.setAttribute("x", String(anchorX));
		tspan.setAttribute("y", String(baselineY));
		groundRects.push(...createLineGrounds(line, baselineY));
		lineTop += line.height;
		// Nothing carries the drawn font into the exported SVG (it has no
		// @font-face), so a renderer without the family installed substitutes one
		// and lays the line out at another width — wider for Latin, narrower for
		// CJK — pushing a line that fits its box past the edge. Pinning the advance
		// to the measured width makes the substitute fit instead; with the drawn
		// family present the two agree to a hundredth of a pixel. Zero width is the
		// empty line handled below.
		if (line.width > 0) {
			tspan.setAttribute("textLength", String(line.width));
			tspan.setAttribute("lengthAdjust", "spacingAndGlyphs");
		}

		const styledPieces = line.pieces.filter((piece) => piece.text !== "");
		if (styledPieces.length === 0) {
			// Zero-width space (U+200B) keeps empty lines from collapsing
			tspan.textContent = "\u200b";
		} else if (
			styledPieces.length === 1 &&
			styledPieces[0].link === undefined
		) {
			setRunAttributes(tspan, styledPieces[0], style);
			tspan.textContent = styledPieces[0].text;
		} else {
			tspan.append(...styledPieces.map((piece) => createRunNode(piece, style)));
		}
		textElement.appendChild(tspan);
	}

	return [...groundRects, textElement];
};

/** The replacement group, carrying over the foreignObject's own transform. */
const createReplacementGroup = (
	geometry: ForeignObjectGeometry,
): SVGGElement => {
	const group = document.createElementNS(SVG_NS, "g") as SVGGElement;
	if (geometry.transform) {
		group.setAttribute("transform", geometry.transform);
	}
	return group;
};

/**
 * Measures the content of a foreignObject and returns a `<g>` (with the same
 * transform) wrapping the equivalent SVG `<text>`.
 *
 * Expects the TextOverlayFrame DOM contract (`foreignObject > wrapper >
 * content`): the wrapper supplies the vertical placement, the content element
 * the typography. Connector labels have their own shape and go through
 * connectorLabelToSvgGroup instead.
 *
 * @param liveForeignObject - foreignObject in the live DOM (for computed style and innerText)
 * @param clonedForeignObject - foreignObject in the clone (source of geometry attributes)
 * @param measureContext - Canvas 2D context used to measure text width
 * @returns The replacement `<g>` element, or null when there is no text to draw
 */
export const foreignObjectToSvgText = (
	liveForeignObject: Element,
	clonedForeignObject: Element,
	measureContext: CanvasRenderingContext2D,
): SVGGElement | null => {
	const wrapper = liveForeignObject.firstElementChild;
	const textDiv = wrapper?.firstElementChild;
	if (!wrapper || !textDiv) {
		return null;
	}

	const content = readRenderedText(textDiv);
	if (content === null) {
		return null;
	}

	const textStyle = getComputedStyle(textDiv);
	// The wrapper's align-items is read as TextOverlayFrame wrote it rather than
	// as it computes: Chrome 158 computes "flex-start" / "flex-end" to
	// "flow-start" / "flow-end".
	const style = readSvgTextStyle(
		textStyle,
		toVerticalAlign((wrapper as HTMLElement).style.alignItems),
	);
	const geometry = readForeignObjectGeometry(clonedForeignObject);

	const group = createReplacementGroup(geometry);
	group.append(
		...createSvgText(
			readTextRuns(textDiv),
			style,
			{
				...geometry,
				insetX: parsePxOr(textStyle.paddingLeft, 6),
				insetY: parsePxOr(textStyle.paddingTop, 2),
			},
			measureContext,
		),
	);
	return group;
};

/**
 * True for the foreignObject a connector label is drawn in (the attributes
 * ConnectorLabel.tsx puts on it, read by isConnectorLabelPart).
 *
 * @param foreignObject - Any foreignObject of the canvas SVG (live or cloned)
 */
export const isConnectorLabelForeignObject = (
	foreignObject: Element,
): boolean =>
	isConnectorLabelPart(
		foreignObject.getAttribute("data-kind") ?? undefined,
		foreignObject.getAttribute("data-part") ?? undefined,
	);

/**
 * Builds the `<rect>` standing in for the label box's background and border,
 * or null when neither paints anything.
 *
 * A CSS border is drawn inside the border box while an SVG stroke straddles
 * the path, so the rect is inset by half the border width (and its corner
 * radius shrinks by the same amount) to land on the same pixels.
 */
const createLabelBoxRect = (
	boxStyle: CSSStyleDeclaration,
	geometry: ForeignObjectGeometry,
): SVGRectElement | null => {
	const background = boxStyle.backgroundColor;
	const hasBackground = !isTransparentColor(background);
	const borderWidth = parsePxOr(boxStyle.borderTopWidth, 0);
	const borderColor = boxStyle.borderTopColor;
	const hasBorder = borderWidth > 0 && !isTransparentColor(borderColor);
	if (!hasBackground && !hasBorder) {
		return null;
	}

	const inset = hasBorder ? borderWidth / 2 : 0;
	const rect = document.createElementNS(SVG_NS, "rect");
	rect.setAttribute("x", String(geometry.x + inset));
	rect.setAttribute("y", String(geometry.y + inset));
	rect.setAttribute("width", String(Math.max(0, geometry.width - inset * 2)));
	rect.setAttribute("height", String(Math.max(0, geometry.height - inset * 2)));

	const radius = parsePxOr(boxStyle.borderTopLeftRadius, 0);
	if (radius > 0) {
		rect.setAttribute("rx", String(Math.max(0, radius - inset)));
		rect.setAttribute("ry", String(Math.max(0, radius - inset)));
	}

	rect.setAttribute("fill", hasBackground ? background : "none");
	if (hasBorder) {
		rect.setAttribute("stroke", borderColor);
		rect.setAttribute("stroke-width", String(borderWidth));
		const dasharray = borderStyleToDasharray(
			boxStyle.borderTopStyle,
			borderWidth,
		);
		if (dasharray) {
			rect.setAttribute("stroke-dasharray", dasharray);
		}
	}
	return rect;
};

/**
 * Converts a connector label foreignObject into a `<g>` holding its box
 * `<rect>` (background + border) and its `<text>`.
 *
 * Expects the ConnectorLabel DOM contract (`foreignObject > LabelBox >
 * LabelTextBlock > (text | one span per run)`): unlike a text overlay, the
 * LabelBox both paints the box and carries the typography, its padding and
 * `text-align` included, while the block inside it holds only the runs. The
 * generic conversion cannot be used: it reads the typography and the inset off
 * the inner element, and it draws no box.
 *
 * @param liveForeignObject - Label foreignObject in the live DOM (source of the
 *   computed box/text styles and of innerText)
 * @param clonedForeignObject - Its counterpart in the clone (source of the
 *   geometry attributes, which already carry label.position / label.offset)
 * @param measureContext - Canvas 2D context used to measure text width
 * @returns The replacement `<g>` element, or null when the label has no text
 */
export const connectorLabelToSvgGroup = (
	liveForeignObject: Element,
	clonedForeignObject: Element,
	measureContext: CanvasRenderingContext2D,
): SVGGElement | null => {
	const labelBox = liveForeignObject.firstElementChild;
	const textBlock = labelBox?.firstElementChild;
	if (!labelBox || !textBlock) {
		return null;
	}

	if (readRenderedText(textBlock) === null) {
		return null;
	}

	const boxStyle = getComputedStyle(labelBox);
	const geometry = readForeignObjectGeometry(clonedForeignObject);

	const group = createReplacementGroup(geometry);
	const rect = createLabelBoxRect(boxStyle, geometry);
	if (rect) {
		group.appendChild(rect);
	}

	// The LabelBox always centers its text with flex (align-items /
	// justify-content, see ConnectorLabelStyled), hence "middle": the block is
	// centered on the box, not offset from the padding edge.
	const borderWidth = parsePxOr(boxStyle.borderTopWidth, 0);
	group.append(
		...createSvgText(
			readTextRuns(textBlock),
			readSvgTextStyle(boxStyle, "middle"),
			{
				...geometry,
				insetX: parsePxOr(boxStyle.paddingLeft, 6) + borderWidth,
				insetY: parsePxOr(boxStyle.paddingTop, 2) + borderWidth,
			},
			measureContext,
		),
	);
	return group;
};
