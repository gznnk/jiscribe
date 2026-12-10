import type { CanvasDoc } from "@jiscribe/doc";

/**
 * Output pixels per world px a PNG is drawn at when nothing asks for another
 * scale.
 */
export const RENDER_DEFAULT_SCALE = 1;

/**
 * Margin in world px kept around the drawing when an image is drawn to fit its
 * content, for documents that declare no `view.padding` of their own.
 *
 * Wider than the canvas's own export default (16), because a drawn image is
 * looked at on its own rather than inside an editor: the drawing needs room to
 * sit in, and the margin is also what keeps a stroke or an arrowhead reaching
 * past its shape's bounds from being cropped.
 */
export const RENDER_CONTENT_MARGIN = 40;

/**
 * The margin to frame a drawing with when it is drawn to fit its content.
 *
 * @param doc The document as it is to be drawn
 * @returns {@link RENDER_CONTENT_MARGIN}, or undefined when the document
 *   declares `view.padding`: it has said how it wants to be framed already, and
 *   naming a margin would silently overrule it
 */
export const resolveRenderContentMargin = (
	doc: CanvasDoc,
): number | undefined =>
	doc.view?.padding === undefined ? RENDER_CONTENT_MARGIN : undefined;

/**
 * The document to draw, with the background a drawn image is laid on written
 * into it, and whether the image is to be left transparent instead.
 *
 * `background` is a field of the document and the canvas already honours it for
 * both display and export, so writing it there is the whole mechanism. The white
 * default is deliberate: a document that names no background follows the
 * viewer's theme on screen, which a file being handed to someone else cannot do.
 *
 * @param doc The document to draw; returned as it is when nothing is painted
 *   over its own background
 * @param background A CSS colour to paint behind the drawing, `"transparent"`
 *   to paint nothing, or null to keep the document's own `background` (white
 *   when it names none)
 * @returns `doc` is what to draw, never what to embed in the image: that stays
 *   the document as given. `transparent` is true for `"transparent"` alone
 */
export const resolveRenderBackground = (
	doc: CanvasDoc,
	background: string | null,
): { doc: CanvasDoc; transparent: boolean } => {
	if (background === "transparent") {
		return { doc, transparent: true };
	}
	if (background !== null) {
		return { doc: { ...doc, background }, transparent: false };
	}
	return {
		doc: doc.background === undefined ? { ...doc, background: "#ffffff" } : doc,
		transparent: false,
	};
};
