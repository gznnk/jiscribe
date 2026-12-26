import { isOpaqueCssColor } from "../../../foundation/color/isOpaqueCssColor";
import { theme } from "../../../foundation/theme/themeTokens";

/**
 * The color of the document's surface, as DocumentSurfaceContext carries it.
 *
 * A see-through `background` gives what shows through it. Browser-only through
 * {@link isOpaqueCssColor}.
 *
 * @param background the document's `background`; undefined (no surface of its
 *   own) and anything {@link isOpaqueCssColor} rejects give `surfaceBelow`
 * @param surfaceBelow what lies under the document: the theme's canvas color for
 *   a canvas's own document (the default), the surface around the frame for an
 *   embedded canvas's
 * @returns `background` itself when opaque, otherwise `surfaceBelow`; by default
 *   the theme's `var(--jiscribe-canvas-bg, …)` token, which only resolves through CSS
 */
export const resolveDocumentSurface = (
	background: string | undefined,
	surfaceBelow: string = theme.canvasBg,
): string =>
	background !== undefined && isOpaqueCssColor(background)
		? background
		: surfaceBelow;
