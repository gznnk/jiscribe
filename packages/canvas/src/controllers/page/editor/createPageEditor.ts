import type { PageDoc, ParagraphDoc } from "@jiscribe/doc";
import { ParagraphFeatures } from "@jiscribe/doc";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

import { applyPageDoc } from "./applyPageDoc";
import { createPageNode } from "./createPageNode";
import { paragraphMarkerPlugin } from "./plugins/paragraphMarkerPlugin";

/** A page of text on screen, spoken to in terms of the document. */
export type PageEditor = {
	/** Shows another page in place of the one on screen, as one just opened. */
	load: (page: PageDoc) => void;
	/** Takes in a version of the page on screen that was changed elsewhere (applyPageDoc). */
	update: (page: PageDoc) => void;
	/**
	 * What the page says now, as an object to compare and not to read: the same one for as
	 * long as it says the same.
	 */
	readVersion: () => object;
	/** Takes the page off the screen. Nothing may be called on it afterwards. */
	destroy: () => void;
};

/** Whether both ends of what is selected on the web page lie in an element. */
const isSelectionInside = (element: HTMLElement): boolean => {
	const selection = document.getSelection();
	return (
		selection !== null &&
		element.contains(selection.anchorNode) &&
		element.contains(selection.focusNode)
	);
};

/**
 * Puts a page of text on screen. ProseMirror draws it and holds its state.
 *
 * @param container - The element the page's own is appended to
 * @param page - The page to show first
 */
export const createPageEditor = (
	container: HTMLElement,
	page: PageDoc,
): PageEditor => {
	// One for as long as the screen is there: made anew for each version of an empty page,
	// it would read as a change of the page. Not made before a page is empty, as over plain
	// http the browser has no `randomUUID`, and a page with text can be read there too.
	let emptyPageParagraph: ParagraphDoc | null = null;
	const readEmptyPageParagraph = (): ParagraphDoc => {
		emptyPageParagraph ??= {
			id: crypto.randomUUID(),
			type: ParagraphFeatures.type,
		} as ParagraphDoc;
		return emptyPageParagraph;
	};
	const createState = (shownPage: PageDoc): EditorState =>
		EditorState.create({
			doc: createPageNode(shownPage, readEmptyPageParagraph),
			plugins: [paragraphMarkerPlugin],
		});

	const view = new EditorView(container, {
		state: createState(page),
		editable: () => false,
		handleDOMEvents: {
			// ProseMirror takes in no selection reaching into the host's own text, and would
			// copy the one before it; the browser copies what is seen to be selected.
			copy: ({ dom }) => !isSelectionInside(dom),
		},
	});
	return {
		load: (nextPage) => {
			view.updateState(createState(nextPage));
		},
		update: (nextPage) => {
			view.updateState(
				applyPageDoc(
					view.state,
					createPageNode(nextPage, readEmptyPageParagraph),
				),
			);
		},
		readVersion: () => view.state.doc,
		destroy: () => {
			view.destroy();
		},
	};
};
