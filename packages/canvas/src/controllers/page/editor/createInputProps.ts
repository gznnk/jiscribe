import type { Slice } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection, Selection } from "prosemirror-state";
import type { EditorProps, EditorView } from "prosemirror-view";

import { cleanPastedSlice } from "./clipboard/cleanPastedSlice";
import { createClipboardParser } from "./clipboard/createClipboardParser";
import { createClipboardSerializer } from "./clipboard/createClipboardSerializer";
import { preparePastedHtml } from "./clipboard/preparePastedHtml";
import { serializeSliceText } from "./clipboard/serializeSliceText";
import { deleteSelectedText } from "./commands/deleteSelectedText";
import { createHtmlOrTextTransaction } from "./commands/insertHtmlOrText";
import {
	createInsertedTextTransaction,
	createTypedTextTransaction,
} from "./commands/insertText";
import { isWithinParagraph } from "./commands/isWithinParagraph";
import { createMoveTransaction } from "./commands/moveSelectedText";
import type { CompositionOwner } from "./createCompositionOwner";
import type { HistoryDirection, KeyHandlerParams } from "./createKeyHandler";
import { createKeyHandler } from "./createKeyHandler";
import { pageSchema } from "./pageSchema";
import { markOwnStep } from "./pageTransactions";
import { isCssColor } from "../../../foundation/color/isCssColor";
import { isCanvasClipboardText } from "../../utils/canvasClipboardMark";
import { suppressLinkClick } from "../../utils/suppressLinkClick";

type CreateInputPropsParams = {
	composition: CompositionOwner;
	/** A word is being composed from now on. */
	onCompositionStart: () => void;
	/**
	 * The person pastes.
	 *
	 * @param putIn - Puts it in, now or once the word being composed is over
	 */
	onPaste: (putIn: () => void) => void;
} & KeyHandlerParams;

/** What a browser asks for by `beforeinput` where the person undid by a menu of its own. */
const HISTORY_INPUT_TYPES: Record<string, HistoryDirection | undefined> = {
	historyUndo: "undo",
	historyRedo: "redo",
};

/** What a browser puts text in by, a composition's own aside. */
const TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
	"insertText",
	"insertReplacementText",
]);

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

/** What a clipboard or a drop holds, each "" where it has none. */
type BroughtIn = { html: string; text: string };

/** Reads what is brought in, but for files; null for shapes copied on a canvas, which are not text to anyone. */
const readBroughtIn = (data: DataTransfer | null): BroughtIn | null => {
	const text = data?.getData("text/plain") ?? "";
	return data === null || isCanvasClipboardText(text)
		? null
		: { html: data.getData("text/html"), text };
};

/** Whether nothing is selected but blocks of a type the page does not know, which are not copied. */
const isUncopiedSelection = ({ selection }: EditorState): boolean =>
	!selection.empty &&
	selection
		.content()
		.content.content.every(
			({ type }) => type === pageSchema.nodes.unknownBlock,
		);

/**
 * Makes ready for a composition what the browser would write the word over by itself:
 * paragraphs selected across are deleted, as by a letter typed over them.
 */
const prepareComposition = (view: EditorView): void => {
	if (!isWithinParagraph(view.state.selection)) {
		view.dispatch(deleteSelectedText(view.state.tr));
	}
};

/**
 * Text that comes by neither a key nor a composition, as from an emoji panel or by
 * dictation. Over more than the text of one paragraph the browser would write it as it
 * sees fit; it goes the way of a typed letter there (`handleTextInput`).
 *
 * @returns Whether it was seen to; the browser is to write it where it was not
 */
const handlePlainInput = (
	view: EditorView,
	{ inputType, isComposing, data, dataTransfer }: InputEvent,
): boolean => {
	const { selection } = view.state;
	if (
		isComposing ||
		!TEXT_INPUT_TYPES.has(inputType) ||
		isWithinParagraph(selection)
	) {
		return false;
	}
	const text = data ?? dataTransfer?.getData("text/plain") ?? "";
	if (text !== "" && !(selection instanceof NodeSelection)) {
		view.dispatch(createTypedTextTransaction(view.state, text));
	}
	return true;
};

/** Moves the selected text, or puts in what comes from elsewhere, where it is dropped. */
const handleDrop = (
	view: EditorView,
	event: DragEvent,
	slice: Slice,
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
	const createDropTransaction = (): Transaction | null => {
		const broughtIn = readBroughtIn(event.dataTransfer);
		if (broughtIn === null) {
			return null;
		}
		const { html, text } = broughtIn;
		const targetState = state.apply(
			state.tr.setSelection(Selection.near(state.doc.resolve(position))),
		);
		// Of plain text alone ProseMirror makes HTML, which is not looked at.
		return html === ""
			? createInsertedTextTransaction(targetState, text)
			: createHtmlOrTextTransaction(targetState, slice, text);
	};
	const transaction = isMove
		? createMoveTransaction(state, position)
		: createDropTransaction();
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
	onCompositionStart,
	onPaste,
	...keyHandlerParams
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
		onCompositionStart();
		prepareComposition(view);
	};
	/** The plain text beside the HTML that is on its way through ProseMirror. */
	let textBesideHtml = "";
	const putIn = (
		view: EditorView,
		event: ClipboardEvent,
		{ html, text }: BroughtIn,
	): void => {
		if (html !== "") {
			textBesideHtml = text;
			view.pasteHTML(html, event);
			return;
		}
		const transaction = createInsertedTextTransaction(view.state, text);
		if (transaction !== null) {
			view.dispatch(transaction);
		}
	};
	return {
		clipboardSerializer: createClipboardSerializer(),
		clipboardTextSerializer: serializeSliceText,
		clipboardParser: createClipboardParser(),
		transformPastedHTML: preparePastedHtml,
		transformPasted: (slice) => cleanPastedSlice(slice, isCssColor),
		// Asked by `pasteHTML`. True for a slice with nothing in it as well: ProseMirror
		// would delete what is selected.
		handlePaste: (view, _event, slice) => {
			const transaction = createHtmlOrTextTransaction(
				view.state,
				slice,
				textBesideHtml,
			);
			if (transaction !== null) {
				view.dispatch(transaction);
			}
			return true;
		},
		handleKeyDown: createKeyHandler(keyHandlerParams),
		handleTextInput: (view, from, to, text) => {
			const { selection } = view.state;
			if (selection instanceof NodeSelection) {
				// Typed over a selected block, which stays.
				return true;
			}
			if (
				isWithinParagraph(selection) ||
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
				if (view.editable && handlePlainInput(view, event)) {
					event.preventDefault();
					return true;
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
					keyHandlerParams.onHistoryRequest(historyDirection);
				}
				return true;
			},
			// Taken from ProseMirror, which leaves a paste to the browser while it takes a word
			// to be composed: that would write into the page itself.
			paste: (view, event) => {
				if (!view.editable) {
					return false;
				}
				event.preventDefault();
				const broughtIn = readBroughtIn(event.clipboardData);
				if (broughtIn !== null) {
					onPaste(() => {
						putIn(view, event, broughtIn);
					});
				}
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
				if (!isUncopiedSelection(state)) {
					const { dom, text } = view.serializeForClipboard(
						state.selection.content(),
					);
					event.clipboardData.clearData();
					event.clipboardData.setData("text/html", dom.innerHTML);
					event.clipboardData.setData("text/plain", text);
				}
				view.dispatch(
					markOwnStep(deleteSelectedText(state.tr)).scrollIntoView(),
				);
				return true;
			},
			// ProseMirror takes in no selection reaching into the host's own text, and would
			// copy the one before it; the browser copies what is seen to be selected.
			copy: ({ dom, state }, event) => {
				if (!isSelectionInside(dom)) {
					return true;
				}
				if (!isUncopiedSelection(state)) {
					return false;
				}
				// The clipboard stays as it was.
				event.preventDefault();
				return true;
			},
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
