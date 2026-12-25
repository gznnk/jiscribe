import { PAGE_PICTURE_REFUSAL } from "@jiscribe/doc";

/**
 * Why an image (.jis.png / .jis.svg) carrying a page document is not put on
 * display, as open_canvas and the windows say it. A save of one is a drawing of its
 * document, and there is none: what a person typed would be lost.
 */
export const PAGE_IMAGE_DISPLAY_REFUSAL = `${PAGE_PICTURE_REFUSAL}, so nothing changed in the viewer could be saved to this image; open a .jis file holding the document instead`;
