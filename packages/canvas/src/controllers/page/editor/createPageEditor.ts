import type { CanvasDoc } from "@jiscribe/doc";
import { history, redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { EditorState, Selection, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

import { applyPageDoc } from "./applyPageDoc";
import { createInsertedTextTransaction } from "./commands/insertText";
import { convertPageNodeToFile } from "./convertPageNodeToFile";
import { createCompositionOwner } from "./createCompositionOwner";
import { createInputProps } from "./createInputProps";
import type { HistoryDirection } from "./createKeyHandler";
import { createPageNode } from "./createPageNode";
import { createUndoStepKeys } from "./createUndoStepKeys";
import { createFirstSelection, readBlockId } from "./followSelection";
import { mergePageBlocks } from "./mergePageBlocks";
import { applyPageTransaction, isOwnStep } from "./pageTransactions";
import { createParagraphMarkerPlugin } from "./plugins/createParagraphMarkerPlugin";
import { createParagraphRepairPlugin } from "./plugins/createParagraphRepairPlugin";
import { createSelectedBlockPlugin } from "./plugins/createSelectedBlockPlugin";
import {
	createSelectionMarkPlugin,
	readMarkedIds,
	setSelectionMarks,
} from "./plugins/createSelectionMarkPlugin";

/** Undo steps the page keeps. A step of text is small, so there are more than a canvas has. */
const MAX_UNDO_STEPS = 500;

/** How long a pause in typing starts a new undo step, in ms. */
const UNDO_STEP_PAUSE = 1000;

/** What of the page something outside of it is drawn or told by. */
export type PageSummary = {
	/** The selected blocks, top to bottom (PageEditor.readSelectedIds). */
	selectedIds: readonly string[];
	/** The color of the paper as the page holds it now; null where it holds none. */
	background: string | null;
};

type CreatePageEditorParams = {
	/** The element the page's own is appended to. */
	container: HTMLElement;
	/** The page document to show first. */
	file: CanvasDoc;
	/** Whether the page is only to be read. */
	isViewOnly: boolean;
	/** What the text is called to a screen reader. */
	label: string;
	/**
	 * Takes every change of the document made on the page, at once: one call a letter, and
	 * one a word while an IME is composing it.
	 *
	 * @param file - The document as it is now, sharing the blocks it leaves alone with the
	 *   one before
	 * @param undoStepKey - See CanvasCommitInfo
	 */
	onCommit: (file: CanvasDoc, undoStepKey: string | null) => void;
	/** Called when the summary changed, not on every change of the page. */
	onSummaryChange: (summary: PageSummary) => void;
	/** The last word composed was given up for a version from outside. */
	onInputLost: () => void;
	/** The person asks to undo or redo; answers whether that was seen to elsewhere. */
	onHistoryRequest: (direction: HistoryDirection) => boolean;
	/** The person asks to leave the text (Escape). */
	onLeave: () => void;
};

/** A page of text on screen, spoken to in terms of the document. */
export type PageEditor = {
	/** Shows another page in place of the one on screen, as one just opened. */
	load: (file: CanvasDoc) => void;
	/**
	 * Takes in a version of the page on screen that was changed elsewhere (applyPageDoc);
	 * at the end of the composition while a word is being composed.
	 */
	update: (file: CanvasDoc) => void;
	/**
	 * Takes note that the host is back at a document handed over by the page: a version
	 * still waiting for the end of a composition is not what the host holds any more.
	 *
	 * @param file - The document, not of necessity the last one handed over
	 */
	acknowledge: (file: CanvasDoc) => void;
	/** Stops the page being written in or allows it again; a word being composed is handed over first. */
	setViewOnly: (isViewOnly: boolean) => void;
	setLabel: (label: string) => void;
	/**
	 * Puts the focus in the text, without scrolling to it.
	 *
	 * @returns False on a page only read, whose text takes no focus
	 */
	focus: () => boolean;
	/**
	 * Puts the caret at the start of the first paragraph that starts in sight, unless the
	 * person has already done something on the page.
	 *
	 * @param top - The upper edge of what is in sight, in client px
	 */
	placeCaretInSight: (top: number) => void;
	/**
	 * The ids of the selected blocks, top to bottom: the marked ones (select), or those a
	 * stretch of selected text touches. None for a caret, and none on a page only read.
	 */
	readSelectedIds: () => string[];
	/**
	 * Marks blocks as selected in place of what is; the caret stays. Changes nothing where
	 * those are the selected ones already, and on a page only read.
	 *
	 * @returns The ids asked for that the page has no block of, or every one of them on a
	 *   page only read
	 */
	select: (ids: readonly string[]) => string[];
	/** The id of the paragraph a word is being composed in; null while none is. */
	readComposedId: () => string | null;
	/**
	 * What the page says now, as an object to compare and not to read: the same one for as
	 * long as it says the same.
	 */
	readVersion: () => object;
	/** Whether there is a step to go to, and the page may be changed now. */
	canStepHistory: (direction: HistoryDirection) => boolean;
	/** Goes one step in the page's own history; answers whether it did. */
	stepHistory: (direction: HistoryDirection) => boolean;
	/**
	 * Undoes back to a version of readVersion, as one change.
	 *
	 * @returns Whether the page is at it now; false changes nothing
	 */
	revertTo: (version: object) => boolean;
	/** Takes the page off the screen. Nothing may be called on it afterwards. */
	destroy: () => void;
};

/** A version of the page as the host holds it, and the node it is on screen. */
type HostVersion = { file: CanvasDoc; node: Node };

const createHostVersion = (file: CanvasDoc): HostVersion => ({
	file,
	node: createPageNode(file),
});

const isSameList = (a: readonly string[], b: readonly string[]): boolean =>
	a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Puts a page of text on screen. ProseMirror draws it and holds its state, its history
 * included.
 */
export const createPageEditor = ({
	container,
	file: firstFile,
	isViewOnly,
	label: firstLabel,
	onCommit,
	onSummaryChange,
	onInputLost,
	onHistoryRequest,
	onLeave,
}: CreatePageEditorParams): PageEditor => {
	const plugins = [
		createParagraphRepairPlugin(),
		createParagraphMarkerPlugin(),
		createSelectionMarkPlugin(),
		createSelectedBlockPlugin(),
		history({ depth: MAX_UNDO_STEPS, newGroupDelay: UNDO_STEP_PAUSE }),
	];
	const createState = (pageNode: Node): EditorState =>
		EditorState.create({
			doc: pageNode,
			selection: createFirstSelection(pageNode),
			plugins,
		});

	let label = firstLabel;
	/** What the host asked for last; the end of a composition is waited for. */
	let isViewOnlyWanted = isViewOnly;
	let isEditable = !isViewOnly;
	/** The last version handed over or taken in: what the host is taken to hold. */
	let hostVersion = createHostVersion(firstFile);
	/** The last version that came while a word was being composed; null once taken in. */
	let heldVersion: HostVersion | null = null;
	/** The texts pasted while a word was being composed, in order. */
	let heldPastes: string[] = [];
	let hasPersonActed = false;
	const undoStepKeys = createUndoStepKeys();

	const readSelectedIds = (): string[] => {
		if (isViewOnlyWanted) {
			return [];
		}
		const { doc, selection } = view.state;
		const markedIds = readMarkedIds(view.state);
		const selectedIds: string[] = [];
		const addBlock = (block: Node): false => {
			const id = readBlockId(block);
			if (id !== null && (markedIds.size === 0 || markedIds.has(id))) {
				selectedIds.push(id);
			}
			return false;
		};
		if (markedIds.size > 0) {
			doc.forEach(addBlock);
		} else if (!selection.empty) {
			doc.nodesBetween(selection.from, selection.to, addBlock);
		}
		return selectedIds;
	};

	let summary: PageSummary = {
		selectedIds: [],
		background: hostVersion.node.attrs.background,
	};
	const reportSummary = (): void => {
		const selectedIds = readSelectedIds();
		const { background } = view.state.doc.attrs;
		if (
			background !== summary.background ||
			!isSameList(selectedIds, summary.selectedIds)
		) {
			summary = { selectedIds, background };
			onSummaryChange(summary);
		}
	};

	/** The one place a document is handed over from. */
	const deliver = (isTyped: boolean): void => {
		const { doc } = view.state;
		if (composition.isComposing() || doc.eq(hostVersion.node)) {
			return;
		}
		hostVersion = { file: convertPageNodeToFile(doc), node: doc };
		onCommit(hostVersion.file, undoStepKeys.readNextKey(view.state, isTyped));
	};

	const showState = (state: EditorState): void => {
		view.updateState(state);
		reportSummary();
	};

	const dispatchTransaction = (transaction: Transaction): void => {
		hasPersonActed = true;
		const { doc: previousDoc } = view.state;
		showState(applyPageTransaction(view.state, transaction));
		if (view.state.doc !== previousDoc) {
			deliver(!isOwnStep(transaction));
		}
	};

	/** Takes in a version from outside, keeping what is on the page and not handed over yet. */
	const takeInVersion = (version: HostVersion): void => {
		const { blocks, isMineKept } = mergePageBlocks({
			base: hostVersion.node.children,
			mine: view.state.doc.children,
			theirs: version.node.children,
		});
		hostVersion = version;
		undoStepKeys.forget();
		showState(
			applyPageDoc(
				view.state,
				blocks === version.node.children
					? version.node
					: version.node.type.create(version.node.attrs, blocks),
			),
		);
		if (!isMineKept) {
			onInputLost();
		}
	};

	const insertText = (text: string): void => {
		const transaction = createInsertedTextTransaction(view.state, text);
		if (transaction !== null) {
			view.dispatch(transaction);
		}
	};

	const applyViewOnly = (): void => {
		if (isEditable !== isViewOnlyWanted) {
			return;
		}
		isEditable = !isViewOnlyWanted;
		view.setProps({});
		if (readMarkedIds(view.state).size > 0) {
			view.updateState(view.state.apply(setSelectionMarks(view.state.tr, [])));
		}
		reportSummary();
	};

	const composition = createCompositionOwner(() => {
		// First what came from outside: handed over before it, the word would overwrite it.
		if (heldVersion !== null) {
			const version = heldVersion;
			heldVersion = null;
			takeInVersion(version);
		}
		deliver(true);
		for (const text of heldPastes.splice(0)) {
			insertText(text);
		}
		applyViewOnly();
	});

	const isHistoryBlocked = (): boolean =>
		isViewOnlyWanted || composition.isComposing();
	const canStepHistory = (direction: HistoryDirection): boolean =>
		!isHistoryBlocked() &&
		(direction === "undo" ? undoDepth : redoDepth)(view.state) > 0;
	const stepHistory = (direction: HistoryDirection): boolean =>
		canStepHistory(direction) &&
		(direction === "undo" ? undo : redo)(view.state, dispatchTransaction);
	/** What every way of undoing the person has comes to. */
	const requestHistoryStep = (direction: HistoryDirection): void => {
		if (!isHistoryBlocked() && !onHistoryRequest(direction)) {
			stepHistory(direction);
		}
	};

	const view: EditorView = new EditorView(container, {
		state: createState(hostVersion.node),
		dispatchTransaction,
		editable: () => isEditable,
		attributes: () => {
			const attributes: Record<string, string> = !isEditable
				? {}
				: {
						role: "textbox",
						"aria-multiline": "true",
						"aria-label": label,
						spellcheck: "false",
						// Tab goes past the text, and Escape is how it is left.
						tabindex: "-1",
					};
			return attributes;
		},
		...createInputProps({
			composition,
			onPaste: (text) => {
				if (composition.isComposing()) {
					heldPastes.push(text);
				} else {
					insertText(text);
				}
			},
			onHistoryRequest: requestHistoryStep,
			onLeave,
		}),
	});

	return {
		load: (file) => {
			const hadFocus = view.hasFocus();
			// The browser goes on composing whatever becomes of the page, and would put the
			// word into the next one.
			view.dom.blur();
			composition.forget();
			heldVersion = null;
			heldPastes = [];
			undoStepKeys.forget();
			hasPersonActed = false;
			hostVersion = createHostVersion(file);
			showState(createState(hostVersion.node));
			applyViewOnly();
			if (hadFocus) {
				view.focus();
			}
		},
		update: (file) => {
			if (file === hostVersion.file) {
				heldVersion = null;
				return;
			}
			const version = createHostVersion(file);
			if (version.node.eq(hostVersion.node)) {
				hostVersion = { file, node: hostVersion.node };
				heldVersion = null;
			} else if (composition.isComposing()) {
				heldVersion = version;
			} else {
				takeInVersion(version);
			}
		},
		acknowledge: (file) => {
			if (
				heldVersion !== null &&
				(file === hostVersion.file || createPageNode(file).eq(hostVersion.node))
			) {
				heldVersion = null;
			}
		},
		setViewOnly: (nextIsViewOnly) => {
			isViewOnlyWanted = nextIsViewOnly;
			if (!composition.isComposing()) {
				applyViewOnly();
				return;
			}
			if (nextIsViewOnly) {
				// Not left for the person to confirm: WebKit ends the composition once before
				// the confirmed word comes, which a page only read would not take.
				view.dom.blur();
				composition.endSoon();
			}
		},
		setLabel: (nextLabel) => {
			label = nextLabel;
			view.setProps({});
		},
		focus: () => {
			if (isViewOnlyWanted) {
				return false;
			}
			view.focus();
			return true;
		},
		placeCaretInSight: (top) => {
			if (hasPersonActed) {
				return;
			}
			const { doc } = view.state;
			let caret: number | null = null;
			let position = 0;
			// The page draws one element per block and nothing between them.
			let element = view.dom.firstElementChild;
			for (const block of doc.children) {
				if (block.isTextblock) {
					caret = position + 1;
					if (element!.getBoundingClientRect().top >= top) {
						break;
					}
				}
				position += block.nodeSize;
				element = element!.nextElementSibling;
			}
			if (caret !== null) {
				view.updateState(
					view.state.apply(
						view.state.tr.setSelection(TextSelection.create(doc, caret)),
					),
				);
			}
		},
		readSelectedIds,
		select: (ids) => {
			const requestedIds = [...new Set(ids)];
			if (isViewOnlyWanted) {
				return requestedIds;
			}
			const { doc, selection } = view.state;
			const blockIds = new Set(doc.children.map(readBlockId));
			const wantedIds = new Set(requestedIds.filter((id) => blockIds.has(id)));
			const selectedIds = readSelectedIds();
			if (
				selectedIds.length !== wantedIds.size ||
				!selectedIds.every((id) => wantedIds.has(id))
			) {
				const transaction = setSelectionMarks(view.state.tr, [...wantedIds]);
				if (!selection.empty && !composition.isComposing()) {
					transaction.setSelection(
						Selection.findFrom(selection.$head, 1, true) ??
							Selection.findFrom(selection.$head, -1, true) ??
							selection,
					);
				}
				showState(view.state.apply(transaction));
			}
			return requestedIds.filter((id) => !blockIds.has(id));
		},
		readComposedId: () => {
			const { parent, depth } = view.state.selection.$head;
			return composition.isComposing() && depth > 0
				? readBlockId(parent)
				: null;
		},
		readVersion: () => view.state.doc,
		canStepHistory,
		stepHistory,
		revertTo: (version) => {
			let { state } = view;
			if (state.doc === version) {
				return true;
			}
			if (isHistoryBlocked()) {
				return false;
			}
			while (!state.doc.eq(version as Node)) {
				const isUndone = undo(state, (transaction) => {
					state = state.apply(transaction);
				});
				if (!isUndone) {
					return false;
				}
			}
			showState(state);
			deliver(false);
			return true;
		},
		destroy: () => {
			composition.forget();
			view.destroy();
		},
	};
};
