import styled from "@emotion/styled";
import type { ParagraphKind } from "@jiscribe/doc";
import {
	calcParagraphSpaceBefore,
	DEFAULT_PARAGRAPH_KIND,
	MAX_LIST_LEVEL,
	PARAGRAPH_LOOKS,
	ParagraphKinds,
	TEXT_LINE_HEIGHT,
} from "@jiscribe/doc";

import {
	LIST_LEVEL_ATTRIBUTE,
	MARKER_ATTRIBUTE,
	PARAGRAPH_KIND_ATTRIBUTE,
	UNKNOWN_TYPE_ATTRIBUTE,
} from "./pageDomAttributes";
import { resolveParagraphFace } from "./resolveParagraphFace";
import { scrollbarStyles } from "../../foundation/theme/themeScrollbarStyles";
import { theme } from "../../foundation/theme/themeTokens";

/** The widest the text gets, however wide the frame is. */
const TEXT_MAX_WIDTH = 720;

/** The least room beside the text, where the frame is narrower than that. */
const SIDE_MARGIN = 20;

const TOP_MARGIN = 72;

/** Room under the last line, in shares of the frame's height, so that it can be read off the bottom edge. */
const BOTTOM_MARGIN = "40%";

/** Width of the line beside a quote, inside the room its `indent` leaves. */
const QUOTE_LINE_WIDTH = 3;

/** From a heading's number to its text. */
const HEADING_NUMBER_GAP = 8;

/** From the left edge of the room a list item's marker stands in to the marker. */
const LIST_MARKER_INSET = 4;

/** Rounding and inner margin of what is drawn as a box: a block of code, an unknown one. */
const BOX_STYLE = "border-radius: 4px; padding: 10px 12px;";

/** The text's own color, thinned, so that it sets something apart on any paper. */
const thinInk = (percent: number): string =>
	`color-mix(in srgb, ${theme.objectInk} ${percent}%, transparent)`;

const selectKind = (kind: ParagraphKind): string =>
	`[${PARAGRAPH_KIND_ATTRIBUTE}="${kind}"]`;

/** The `font` a kind is set in. */
const buildKindFont = (kind: ParagraphKind): string => {
	const { fontStyle, fontWeight, fontFamily } = resolveParagraphFace(kind);
	return `${fontStyle} ${fontWeight} ${PARAGRAPH_LOOKS[kind].fontSize}px / ${TEXT_LINE_HEIGHT} ${fontFamily}`;
};

/** How each kind is set, as PARAGRAPH_LOOKS says. */
const kindRules = ParagraphKinds.map(
	(kind) => `${selectKind(kind)} {
		margin: ${calcParagraphSpaceBefore(null, kind)}px 0 0;
		padding: 0 0 0 ${PARAGRAPH_LOOKS[kind].indent}px;
		font: ${buildKindFont(kind)};
	}`,
).join("\n");

/** The space above a paragraph where the kind it follows makes it another one. */
const followingKindRules = ParagraphKinds.flatMap((previousKind) =>
	ParagraphKinds.map((kind) => ({
		selector: `${selectKind(previousKind)} + ${selectKind(kind)}`,
		space: calcParagraphSpaceBefore(previousKind, kind),
		usualSpace: calcParagraphSpaceBefore(null, kind),
	})),
)
	.filter(({ space, usualSpace }) => space !== usualSpace)
	.map(({ selector, space }) => `${selector} { margin-top: ${space}px; }`)
	.join("\n");

const listKinds = ParagraphKinds.filter(
	(kind) => PARAGRAPH_LOOKS[kind].indentPerLevel > 0,
);

/** How far each level of a list stands in, and the room its marker takes in front of the text. */
const listRules = listKinds
	.map((kind) => {
		const { indent, indentPerLevel } = PARAGRAPH_LOOKS[kind];
		const levels = Array.from({ length: MAX_LIST_LEVEL }, (_, i) => i + 1);
		return `${levels
			.map(
				(level) =>
					`${selectKind(kind)}[${LIST_LEVEL_ATTRIBUTE}="${level}"] { padding-left: ${indent + indentPerLevel * level}px; }`,
			)
			.join("\n")}
	${selectKind(kind)}::before {
		box-sizing: border-box;
		min-width: ${indent}px;
		margin: 0 0 0 -${indent}px;
		padding-left: ${LIST_MARKER_INSET}px;
	}`;
	})
	.join("\n");

/** Outermost element of a page's screen: the paper, taking up all the space there is. */
export const PageFrame = styled.div`
	position: relative;
	width: 100%;
	height: 100%;
	overflow: hidden;
	color: ${theme.objectInk};
`;

/**
 * What stays in place over the page while it scrolls: the notices, laid out against the
 * frame. The two rules are the ones they are drawn under on a canvas (CanvasRoot).
 */
export const PageOverlay = styled.div`
	user-select: none;
	-webkit-user-select: none;

	& button {
		font-family: inherit;
	}
`;

/**
 * What the page scrolls in. It takes the focus, so that the browser's own keys scroll
 * it; the ring is left out as it is on the canvas (CanvasRoot).
 */
export const PageScroller = styled.div`
	height: 100%;
	overflow: hidden auto;
	outline: none;
	${scrollbarStyles}

	&::after {
		content: "";
		display: block;
		height: ${BOTTOM_MARGIN};
	}
`;

/**
 * The column of text, holding the page the editor draws.
 *
 * Nothing in here has a `position`, an `opacity` or a `transform`: inside an SVG's
 * `foreignObject` WebKit draws text with one of them somewhere else, and a page is to be
 * shown in a drawing one day. So a list item's marker is put to the left of its text by a
 * negative margin. (The column's own opacity is there only until the fonts have come.)
 */
export const PageColumn = styled.div`
	box-sizing: border-box;
	max-width: ${TEXT_MAX_WIDTH + 2 * SIDE_MARGIN}px;
	margin: 0 auto;
	padding: ${TOP_MARGIN}px ${SIDE_MARGIN}px 0;
	/* A host that centers what is around the canvas would center the text with it. */
	text-align: start;
	/* As the text of a shape wraps and is synthesized (TextContent, CanvasRoot). */
	white-space: pre-wrap;
	word-break: break-word;
	font-synthesis: weight style;
	user-select: text;
	-webkit-user-select: text;

	/* A host's rules for headings, paragraphs and code would reach these. */
	& [${PARAGRAPH_KIND_ATTRIBUTE}] {
		border: none;
		background: none;
		color: inherit;
		letter-spacing: inherit;
		text-align: inherit;
		text-transform: inherit;
		white-space: inherit;
	}
	${kindRules}
	${followingKindRules}

	& [${MARKER_ATTRIBUTE}]::before {
		content: attr(${MARKER_ATTRIBUTE});
		/* Keeps it a word of its own for a screen reader, there being no space after it. */
		display: inline-block;
		margin-right: ${HEADING_NUMBER_GAP}px;
	}
	${listRules}

	& ${selectKind("quote")} {
		border-left: ${QUOTE_LINE_WIDTH}px solid ${thinInk(25)};
		padding-left: ${PARAGRAPH_LOOKS.quote.indent - QUOTE_LINE_WIDTH}px;
		color: ${thinInk(70)};
	}

	& ${selectKind("code")} {
		${BOX_STYLE}
		background: ${thinInk(6)};
	}

	& [${UNKNOWN_TYPE_ATTRIBUTE}] {
		${BOX_STYLE}
		margin-top: ${calcParagraphSpaceBefore(null, DEFAULT_PARAGRAPH_KIND)}px;
		font: ${buildKindFont(DEFAULT_PARAGRAPH_KIND)};
		border: 1px dashed ${thinInk(35)};
		color: ${thinInk(70)};
	}
	& [${UNKNOWN_TYPE_ATTRIBUTE}]::before {
		content: attr(${UNKNOWN_TYPE_ATTRIBUTE});
	}
`;
