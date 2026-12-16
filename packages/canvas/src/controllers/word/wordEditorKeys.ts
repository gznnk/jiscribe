// PROTOTYPE (word mode): the editor's keys that cross paragraph boundaries.
import {
	richTextLength,
	richTextToPlain,
} from "@jiscribe/doc/rules/text/rich/richText";

import {
	getWordBridge,
	isWordParagraph,
	readWordParagraphKind,
	takeWordCaret,
	type WordKind,
	type WordOp,
} from "./wordMode";
import {
	readEditableRichText,
	readEditableSelection,
	setEditableSelection,
} from "../ui/editors/utils/editableTextDom";

const lineRects = (surface: HTMLElement): DOMRect[] => {
	const range = surface.ownerDocument.createRange();
	range.selectNodeContents(surface);
	return Array.from(range.getClientRects()).filter((rect) => rect.height > 0);
};

const caretRect = (surface: HTMLElement): DOMRect | null => {
	const selection = surface.ownerDocument.getSelection();
	if (!selection || selection.rangeCount === 0) {
		return null;
	}
	const range = selection.getRangeAt(0).cloneRange();
	range.collapse(
		selection.focusNode === range.startContainer &&
			selection.focusOffset === range.startOffset,
	);
	const rects = Array.from(range.getClientRects()).filter(
		(rect) => rect.height > 0,
	);
	return rects[0] ?? null;
};

/** Which visual line of the surface the caret is on. */
const caretLine = (
	surface: HTMLElement,
	offset: number,
	length: number,
): { first: boolean; last: boolean; x: number | undefined } => {
	const rects = lineRects(surface);
	const caret = caretRect(surface);
	if (rects.length === 0 || caret === null) {
		return { first: offset === 0, last: offset === length, x: undefined };
	}
	const top = Math.min(...rects.map((rect) => rect.top));
	const bottom = Math.max(...rects.map((rect) => rect.bottom));
	const half = caret.height / 2;
	return {
		first: caret.top < top + half,
		last: caret.bottom > bottom - half,
		x: caret.left,
	};
};

const dispatchWord = (op: WordOp): void => {
	getWordBridge()?.dispatch({ type: "WORD", op });
};

/**
 * Handles a keydown in the in-place editor when it is open on a flow paragraph
 * in word mode. Returns true when the key was taken (default prevented).
 */
export const handleWordKeyDown = (
	event: KeyboardEvent,
	surface: HTMLDivElement,
	objectId: string,
	isComposing: boolean,
): boolean => {
	const bridge = getWordBridge();
	if (
		bridge === undefined ||
		isComposing ||
		event.isComposing ||
		!isWordParagraph(objectId, bridge.getState().objects)
	) {
		return false;
	}
	const take = () => {
		event.preventDefault();
		event.stopPropagation();
		return true;
	};
	const mod = event.ctrlKey || event.metaKey;
	if (mod && (event.key === "z" || event.key === "Z" || event.key === "y")) {
		take();
		const redo = event.key === "y" || event.shiftKey;
		bridge.dispatch({ type: "END_TEXT_EDIT", commit: true });
		bridge.dispatch({ type: "COMMAND", commandId: redo ? "redo" : "undo" });
		return true;
	}
	const selection = readEditableSelection(surface);
	if (selection === null) {
		return false;
	}
	const text = readEditableRichText(surface);
	const length = richTextLength(text);
	const collapsed = selection.start === selection.end;
	const plain = richTextToPlain(text);

	const kind = readWordParagraphKind(objectId, bridge.getState().objects);
	if (event.key === "Tab" && !mod && !event.altKey) {
		take();
		dispatchWord({ kind: "indent", dir: event.shiftKey ? -1 : 1 });
		return true;
	}
	if (
		event.key === "Enter" &&
		!event.shiftKey &&
		!mod &&
		!event.altKey &&
		collapsed &&
		plain === "```"
	) {
		take();
		dispatchWord({ kind: "setKind", wordKind: "code", stripPrefix: 3 });
		return true;
	}
	// A code block takes Enter as a newline of its own; Enter on its empty last
	// line leaves the block.
	if (event.key === "Enter" && kind === "code" && !mod && !event.altKey) {
		if (collapsed && selection.start === length && plain.endsWith("\n")) {
			take();
			dispatchWord({
				kind: "split",
				text,
				start: selection.start - 1,
				end: selection.end,
			});
			return true;
		}
		return false;
	}
	if (event.key === "Enter" && !event.shiftKey && !mod && !event.altKey) {
		take();
		dispatchWord({
			kind: "split",
			text,
			start: selection.start,
			end: selection.end,
		});
		return true;
	}
	if (event.key === "Backspace" && collapsed && selection.start === 0 && !mod) {
		take();
		dispatchWord({ kind: "mergeBackward", text });
		return true;
	}
	if (
		event.key === "Delete" &&
		collapsed &&
		selection.start === length &&
		!mod
	) {
		take();
		dispatchWord({ kind: "mergeForward", text });
		return true;
	}
	if (event.shiftKey || mod || event.altKey) {
		return false;
	}
	if (event.key === "ArrowUp" || event.key === "ArrowDown") {
		const line = caretLine(surface, selection.caretIndex, length);
		const up = event.key === "ArrowUp";
		if ((up && line.first) || (!up && line.last)) {
			take();
			dispatchWord({ kind: "move", dir: up ? -1 : 1, text, clientX: line.x });
			return true;
		}
		return false;
	}
	if (event.key === "ArrowLeft" && collapsed && selection.start === 0) {
		take();
		dispatchWord({ kind: "move", dir: -1, text });
		return true;
	}
	if (event.key === "ArrowRight" && collapsed && selection.start === length) {
		take();
		dispatchWord({ kind: "move", dir: 1, text });
		return true;
	}
	// Markdown-ish shortcuts at the very start of a paragraph.
	if (event.key === " " && collapsed) {
		const before = plain.slice(0, selection.start);
		const shortcut: Record<string, WordKind> = {
			"#": "h1",
			"##": "h2",
			"###": "h3",
			"-": "bullet",
			"*": "bullet",
			"1.": "numbered",
			">": "quote",
			"```": "code",
		};
		const wordKind = shortcut[before];
		if (wordKind !== undefined) {
			take();
			dispatchWord({ kind: "setKind", wordKind, stripPrefix: before.length });
			return true;
		}
	}
	return false;
};

/** Puts the caret where the op that opened this editor asked for. */
export const applyWordCaretRequest = (
	surface: HTMLDivElement,
	objectId: string,
): void => {
	const request = takeWordCaret(objectId);
	if (request === null) {
		return;
	}
	if (request.offset !== undefined) {
		setEditableSelection(
			surface,
			request.offset,
			request.end ?? request.offset,
		);
		return;
	}
	if (request.clientX === undefined) {
		return;
	}
	const rects = lineRects(surface);
	const box = surface.getBoundingClientRect();
	const top =
		rects.length > 0 ? Math.min(...rects.map((rect) => rect.top)) : box.top;
	const bottom =
		rects.length > 0
			? Math.max(...rects.map((rect) => rect.bottom))
			: box.bottom;
	const left = box.left + 1;
	const right = box.right - 1;
	const x = Math.min(Math.max(request.clientX, left), right);
	const y =
		request.clientY !== undefined
			? Math.min(Math.max(request.clientY, top + 2), bottom - 2)
			: request.line === "last"
				? bottom - 4
				: top + 4;
	const ownerDocument = surface.ownerDocument;
	const range = (
		ownerDocument as Document & {
			caretRangeFromPoint?: (x: number, y: number) => Range | null;
		}
	).caretRangeFromPoint?.(x, y);
	if (range && surface.contains(range.startContainer)) {
		const selection = ownerDocument.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
		return;
	}
	// Outside the text (to its right): the end of the nearest line is good enough.
	if (
		request.line === "first" ||
		(request.clientY !== undefined && request.clientY < top)
	) {
		setEditableSelection(surface, 0, 0);
	}
};
