import type { CanvasDoc, ObjectType } from "@jiscribe/doc";
import { isPageDocument } from "@jiscribe/doc";

/** The screen a file is shown on: a canvas (`CanvasFile`) or a page of text (`PageScreen`). */
export type FileScreenKind = "canvas" | "page";

/**
 * Tells which screen shows a document.
 *
 * @param doc - The document to show; its `root` alone is looked at
 * @param enabledObjectTypes - The host's `initialConfig.objectTypes`, undefined when it
 *   restricts nothing. A page document under one that leaves `page` out goes to the
 *   canvas, which holds the page as it does an object of any type it does not know
 */
export const resolveFileScreenKind = (
	doc: CanvasDoc,
	enabledObjectTypes: readonly ObjectType[] | undefined,
): FileScreenKind =>
	isPageDocument(doc) && (enabledObjectTypes?.includes("page") ?? true)
		? "page"
		: "canvas";
