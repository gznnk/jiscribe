import type { Slice } from "prosemirror-model";
import { NodeSelection, Selection } from "prosemirror-state";
import type { EditorProps, EditorView } from "prosemirror-view";

import { deleteSelectedText } from "./commands/deleteSelectedText";
import {
	createInsertedTextTransaction,
	createTypedTextTransaction,
} from "./commands/insertText";
import { createMoveTransaction } from "./commands/moveSelectedText";
import type { CompositionOwner } from "./createCompositionOwner";
import type { HistoryDirection } from "./createKeyHandler";
import { createKeyHandler } from "./createKeyHandler";
import { markOwnStep } from "./pageTransactions";
import { isCanvasClipboardText } from "../../utils/canvasClipboardMark";
import { suppressLinkClick } from "../../utils/suppressLinkClick";

type CreateInputPropsParams = {
	composition: CompositionOwner;
	/** Takes the text of a paste, also of one made while a word is being composed. */
	onPaste: (text: string) => void;
	onHistoryRequest: (direction: HistoryDirection) => void;
	/** The person asks to leave the text (Escape). */
	onLeave: () => void;
};

/** What a browser asks for by `beforeinput` where the person undid by a menu of its own. */
const HISTORY_INPUT_TYPES: Record<string, HistoryDirection | undefined> = {
	historyUndo: "undo",
	historyRedo: "redo",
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

/** Whether a press is one that opens a link in a text being edited. */
const isOpeningPress = ({ ctrlKey, metaKey }: MouseEvent): boolean =>
	ctrlKey || metaKey;

/**
 * Opens a link of the page in a tab of its own. By an anchor outside of the document: a
 * browser opens none that is being edited, and a VSCode webview, which does by the press
 * it hears, would open one in the document a second time.
 */
const openLink = ({ href, target, rel }: HTMLAnchorElement): void => {
	const anchor = document.createElement("a");
	Object.assign(anchor, { href, target, rel });
	anchor.click();
};

/** The plain text of what is brought in; none for shapes copied on a canvas, which are not text to anyone. */
const readBroughtText = (data: DataTransfer | null): string => {
	const text = data?.getData("text/plain") ?? "";
	return isCanvasClipboardText(text) ? "" : text;
};

/**
 * Makes ready for a composition what the browser would write the word over by itself:
 * paragraphs selected across are deleted, as by a letter typed over them.
 */
const prepareComposition = (view: EditorView): void => {
	const { $from, $to } = view.state.selection;
	if (!$from.sameParent($to)) {
		view.dispatch(deleteSelectedText(view.state.tr));
	}
};

/** Moves the selected text, or puts in text from elsewhere, where it is dropped. */
const handleDrop = (
	view: EditorView,
	event: DragEvent,
	_slice: Slice,
	isMove: boolean,
): boolean => {
	const position = view.posAtCoords({
		left: event.clientX,
		top: event.clientY,
	})?.pos;
	if (position === undefined) {
		return true;
	}
	const { state } = view;
	const transaction = isMove
		? createMoveTransaction(state, position)
		: createInsertedTextTransaction(
				state.apply(
					state.tr.setSelection(Selection.near(state.doc.resolve(position))),
				),
				readBroughtText(event.dataTransfer),
			);
	if (transaction !== null) {
		view.focus();
		view.dispatch(transaction);
	}
	return true;
};

/**
 * Makes the props by which the page's view takes what the person does: keys, text,
 * compositions, the clipboard, drops and presses on links. Compositions are followed
 * from here, by ProseMirror's own listener, as CompositionOwner needs.
 */
export const createInputProps = ({
	composition,
	onPaste,
	onHistoryRequest,
	onLeave,
}: CreateInputPropsParams): EditorProps => {
	const startComposition = (view: EditorView): void => {
		if (
			!view.editable ||
			composition.isComposing() ||
			// Refused (createSelectedBlockPlugin).
			view.state.selection instanceof NodeSelection
		) {
			return;
		}
		composition.start();
		prepareComposition(view);
	};
	return {
		handleKeyDown: createKeyHandler({ onHistoryRequest, onLeave }),
		handleTextInput: (view, from, to, text) => {
			const { selection } = view.state;
			if (selection instanceof NodeSelection) {
				// Typed over a selected block, which stays.
				return true;
			}
			if (
				selection.$from.sameParent(selection.$to) ||
				from !== selection.from ||
				to !== selection.to
			) {
				return false;
			}
			view.dispatch(createTypedTextTransaction(view.state, text));
			return true;
		},
		handleDrop,
		handleDOMEvents: {
			compositionstart: startComposition,
			compositionupdate: startComposition,
			compositionend: () => {
				composition.endSoon();
			},
			blur: () => {
				composition.endSoon();
			},
			keydown: (_view, { isComposing }) => {
				if (!isComposing) {
					composition.finish();
				}
			},
			beforeinput: (view, event) => {
				if (!event.isComposing) {
					composition.finish();
				}
				const historyDirection = HISTORY_INPUT_TYPES[event.inputType];
				if (
					!view.editable ||
					(historyDirection === undefined &&
						!event.inputType.startsWith("format"))
				) {
					return false;
				}
				event.preventDefault();
				if (historyDirection !== undefined) {
					onHistoryRequest(historyDirection);
				}
				return true;
			},
			// All of it here, and not in `handlePaste`, which is not asked while ProseMirror
			// takes a word to be composed: the browser would then write into the page itself.
			paste: (view, event) => {
				if (!view.editable) {
					return false;
				}
				event.preventDefault();
				onPaste(readBroughtText(event.clipboardData));
				return true;
			},
			cut: (view, event) => {
				const { state } = view;
				if (
					!view.editable ||
					event.clipboardData === null ||
					state.selection.empty
				) {
					return false;
				}
				event.preventDefault();
				const { dom, text } = view.serializeForClipboard(
					state.selection.content(),
				);
				event.clipboardData.clearData();
				event.clipboardData.setData("text/html", dom.innerHTML);
				event.clipboardData.setData("text/plain", text);
				view.dispatch(
					markOwnStep(deleteSelectedText(state.tr)).scrollIntoView(),
				);
				return true;
			},
			// ProseMirror takes in no selection reaching into the host's own text, and would
			// copy the one before it; the browser copies what is seen to be selected.
			copy: ({ dom }) => !isSelectionInside(dom),
			click: (view, event) => {
				// A page only read leaves its links to the browser.
				if (!view.editable) {
					return;
				}
				if (!isOpeningPress(event)) {
					suppressLinkClick(event);
					return;
				}
				const anchor =
					event.target instanceof Element ? event.target.closest("a") : null;
				if (anchor !== null) {
					openLink(anchor);
				}
			},
		},
	};
};
