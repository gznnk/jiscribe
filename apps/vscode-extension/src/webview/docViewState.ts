import { MAX_NOTICE_DETAIL_LINES, type CanvasDoc } from "@jiscribe/canvas";
import {
	collectLossyContent,
	isPageDocument,
	type CanvasParseResult,
	type LossyContent,
} from "@jiscribe/doc";

import { isSameLossyContent, noLossyContent } from "./lossyContent";
import type { JiscribeDocType } from "../types/messages";

/**
 * Why the text currently in the editor cannot be shown as a canvas.
 *
 * `parse` covers a broken JSON syntax and an unexpected failure inside the
 * validator (both leave us without any document at all); `validation` covers
 * text that is JSON but does not hold up as a CanvasDoc. The per-error details
 * are surfaced in VSCode's Problems panel by the Extension (DiagnosticProvider),
 * so only the parser's own message is carried here.
 */
export type DocViewError =
	{ kind: "parse"; message: string } | { kind: "validation" };

/**
 * What the Webview shows for the document being edited.
 *
 * `doc` is the **last text that parsed clean**, not the last text received: while
 * the editor holds broken text the canvas stays mounted on that document and the
 * error is shown over it (#136). Hand editing and AI streaming both spend most
 * keystrokes in an invalid state, and dropping the document there would rebuild
 * the whole canvas — reducer state, listeners, SVG tree — and lose the viewport
 * on every recovery.
 */
export type DocViewState = {
	/** Last document that parsed clean, or null before the first one arrives. */
	doc: CanvasDoc | null;
	/** Error of the latest text, or null when it parsed clean. */
	error: DocViewError | null;
	/**
	 * Whether `doc` is a page document embedded in an image file. It is shown to be
	 * read only: there is no picture of a page, so the text would be saved while the
	 * picture everyone else sees stays the old one.
	 */
	isPageInPicture: boolean;
	/**
	 * What an edit on the canvas would lose of the text `doc` came from. The same
	 * object for as long as the content is the same, broken text in between included,
	 * so that a notice the person closed is not shown again. A commit leaves it alone,
	 * an undo still bringing the content back. None for a document that cannot be
	 * edited: a read-only one, or a page in a picture.
	 */
	lossyContent: LossyContent;
};

export const initialDocViewState: DocViewState = {
	doc: null,
	error: null,
	isPageInPicture: false,
	lossyContent: noLossyContent,
};

const isSameError = (
	prev: DocViewError | null,
	next: DocViewError,
): boolean => {
	if (prev === null || prev.kind !== next.kind) {
		return false;
	}
	return prev.kind === "parse" && next.kind === "parse"
		? prev.message === next.message
		: true;
};

const withError = (prev: DocViewState, error: DocViewError): DocViewState =>
	// Returning `prev` unchanged for a repeated error keeps the state identity
	// stable, so the keystrokes that follow a broken edit do not re-render the
	// mounted canvas at all.
	isSameError(prev.error, error) ? prev : { ...prev, error };

/**
 * Folds one parse result into the view state.
 *
 * @param prev State before this update; its `doc` is carried over unchanged for
 *   every failing result, which is what keeps the canvas mounted.
 * @param result Outcome of `canvasParser.parse` for the text just received.
 * @param file The edited file: `docType` as the update message gave it, and whether
 *   it is a read-only stand-in, shown view-only.
 */
export const applyParseResult = (
	prev: DocViewState,
	result: CanvasParseResult,
	file: { docType: JiscribeDocType; isReadOnlyDocument: boolean },
): DocViewState => {
	switch (result.kind) {
		case "ok": {
			const isPageInPicture =
				file.docType !== "json" && isPageDocument(result.doc);
			const lossyContent =
				file.isReadOnlyDocument || isPageInPicture
					? noLossyContent
					: collectLossyContent(result.warnings, MAX_NOTICE_DETAIL_LINES);
			return {
				doc: result.doc,
				error: null,
				isPageInPicture,
				lossyContent: isSameLossyContent(prev.lossyContent, lossyContent)
					? prev.lossyContent
					: lossyContent,
			};
		}

		case "structure-error":
		case "semantic-error":
			return withError(prev, { kind: "validation" });

		case "syntax-error":
		case "internal-error":
			return withError(prev, { kind: "parse", message: result.message });
	}
};
