import { readPage } from "./readPage";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";

/**
 * Whether a document is a page of text rather than a drawing, i.e. whether its
 * `root` is exactly one page ({@link readPage}).
 *
 * @param doc - A document the parser accepted; a nested canvas's is always false, a
 *   page being refused there
 */
export const isPageDocument = (doc: CanvasDoc): boolean =>
	readPage(doc) !== null;
