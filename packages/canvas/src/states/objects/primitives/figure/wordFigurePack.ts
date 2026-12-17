// PROTOTYPE (word mode): a figure of the page holds its drawing as a document of
// its own (`meta.wordCanvas`), in that drawing's own coordinates, and the page
// draws it shrunk to the column when it is wider. Shortcuts throughout; see
// wordMode.ts.
import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { FIGURE_MIN_HEIGHT } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import type { Rect } from "@jiscribe/geometry";

/** Room kept above and below a figure's drawing on the page, in page px. */
export const WORD_FIGURE_MARGIN = 16;

/** What a figure of the page holds (`meta.wordCanvas`). */
export type WordFigureCanvas = {
	/** The drawing, in its own coordinates: where it was drawn, never moved by the page. */
	doc: CanvasDoc;
	/** The drawing's bounds in the same coordinates; null when it is empty. */
	bounds: Rect | null;
};

/** The drawing a figure holds, or null for one holding none (empty, or not yet packed). */
export const readWordFigureCanvas = (
	figure: unknown,
): WordFigureCanvas | null => {
	const meta = (figure as { meta?: { wordCanvas?: unknown } } | undefined)
		?.meta;
	const packed = meta?.wordCanvas as WordFigureCanvas | undefined;
	return packed !== undefined &&
		typeof packed === "object" &&
		packed !== null &&
		typeof packed.doc === "object"
		? packed
		: null;
};

/** How a figure's drawing sits on the page: the figure's height, and the drawing's transform. */
export type WordFigureView = {
	height: number;
	/** Shrink applied to the drawing, in (0, 1]. */
	scale: number;
	/** SVG transform from the drawing's coordinates to the page's; null when it draws nothing. */
	transform: string | null;
	/** Where the drawing's point `origin` lands on the page. */
	contentLeft: number;
	contentTop: number;
	/** The drawing's point drawn at (`contentLeft`, `contentTop`): its bounds' top left, or the figure's own when empty. */
	origin: { x: number; y: number };
};

/**
 * Where a figure `width` wide at (`x`, `y`) draws `packed`: the drawing's bounds,
 * shrunk to the width when wider (never grown) and centred, with
 * {@link WORD_FIGURE_MARGIN} above and below; the figure as tall as that comes to.
 */
export const calcWordFigureView = (
	x: number,
	y: number,
	width: number,
	packed: WordFigureCanvas | null,
): WordFigureView => {
	const bounds = packed?.bounds ?? null;
	if (bounds === null) {
		return {
			height: FIGURE_MIN_HEIGHT,
			scale: 1,
			transform: null,
			contentLeft: x,
			contentTop: y,
			origin: { x, y },
		};
	}
	const scale = Math.min(1, width / Math.max(1, bounds.width));
	const left = x + (width - bounds.width * scale) / 2;
	const top = y + WORD_FIGURE_MARGIN;
	return {
		height: Math.max(
			FIGURE_MIN_HEIGHT,
			Math.ceil(bounds.height * scale + 2 * WORD_FIGURE_MARGIN),
		),
		scale,
		transform: `translate(${left} ${top}) scale(${scale}) translate(${-bounds.x} ${-bounds.y})`,
		contentLeft: left,
		contentTop: top,
		origin: { x: bounds.x, y: bounds.y },
	};
};
