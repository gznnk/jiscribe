// @vitest-environment jsdom

import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import { Node } from "prosemirror-model";
import { EditorView } from "prosemirror-view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HIGHLIGHT_PRESET_COLORS } from "../../../style/highlightPresetColors";
import {
	createFileOfBlocks,
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import type { PageEditor } from "../createPageEditor";
import { createPageEditor } from "../createPageEditor";
import type { PageSummary } from "../pageSummary";

/**
 * What is handed over, taken in and undone, by the events jsdom can stand in for: keys the
 * page handles, pastes and the events of a composition. Letters a browser writes are the
 * e2e's (e2e/specs/page).
 */

let container: HTMLElement;
let editor: PageEditor;
const onCommit = vi.fn<(file: CanvasDoc, key: string | null) => void>();
const onSummaryChange = vi.fn<(summary: PageSummary) => void>();
const lastSummary = (): PageSummary => onSummaryChange.mock.lastCall![0];
const onInputLost = vi.fn();
const onHistoryRequest = vi.fn(() => false);
const onLinkRequest = vi.fn();
const onLeave = vi.fn();

const paragraph = (id: string, text = id) => createParagraph(id, { text });

const open = (blocks: ObjectDoc[], isViewOnly = false): CanvasDoc => {
	const file = createFileOfBlocks(blocks);
	editor = createPageEditor({
		container,
		file,
		isViewOnly,
		label: "Document",
		onCommit,
		onSummaryChange,
		onInputLost,
		onHistoryRequest,
		onLinkRequest,
		onLeave,
	});
	editor.setTextMenuOffered(true);
	return file;
};

const surface = () => container.querySelector<HTMLElement>(".ProseMirror")!;
const send = <E extends Event>(event: E): E => {
	surface().dispatchEvent(event);
	return event;
};
const press = (key: string, init: KeyboardEventInit = {}) =>
	send(
		new KeyboardEvent("keydown", {
			key,
			bubbles: true,
			cancelable: true,
			...init,
		}),
	);
const paste = (text: string) =>
	send(
		Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
			clipboardData: {
				getData: (type: string) => (type === "text/plain" ? text : ""),
			},
		}),
	);
const compose = (type: "compositionstart" | "compositionend") =>
	send(new CompositionEvent(type, { bubbles: true }));
const waitForTimers = () =>
	new Promise((resolve) => {
		setTimeout(resolve);
	});
const endComposition = async () => {
	compose("compositionend");
	await waitForTimers();
};

/** Writes a text into a paragraph as the browser does for a key and for an input method: onto the screen. */
const write = async (index: number, text: string) => {
	const element = surface().children[index];
	const node = document.createTextNode(text);
	element.replaceChildren(node);
	getSelection()!.collapse(node, text.length);
	await waitForTimers();
};

const wordsOf = (file: CanvasDoc) =>
	readPage(file)!.children.map(
		(block) => (block as { text?: string }).text ?? "",
	);
const committedWords = () => onCommit.mock.calls.map(([file]) => wordsOf(file));
const textOf = (index: number) => surface().children[index].firstChild!;
const shownWords = () =>
	[...surface().children].map((element) => element.textContent);

beforeEach(() => {
	container = document.createElement("div");
	document.body.append(container);
	// jsdom lays nothing out, and has no such methods for ProseMirror to scroll by.
	Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => new DOMRect();
	vi.clearAllMocks();
});

afterEach(() => {
	editor.destroy();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

describe("createPageEditor: handing over", () => {
	it("hands over every change at once, and nothing for a caret moved", () => {
		open([paragraph("a")]);
		press("a", { code: "KeyA", ctrlKey: true });
		expect(onCommit).not.toHaveBeenCalled();
		paste("one");
		press("Enter");
		expect(committedWords()).toEqual([["one"], ["one", ""]]);
		expect(onCommit.mock.calls.map(([, key]) => key === null)).toEqual([
			true,
			false,
		]);
	});

	it("hands over nothing that came from outside", () => {
		open([paragraph("a")]);
		editor.update(createFileOfBlocks([paragraph("a"), paragraph("b")]));
		editor.load(createFileOfBlocks([paragraph("c")]));
		expect(shownWords()).toEqual(["c"]);
		expect(onCommit).not.toHaveBeenCalled();
	});

	it("compares no block for a caret moved, after a version from outside neither", () => {
		open([paragraph("a"), paragraph("b"), paragraph("c")]);
		editor.update(
			createFileOfBlocks([paragraph("a"), paragraph("b"), paragraph("d")]),
		);
		const isEqual = vi.spyOn(Node.prototype, "eq");
		press("a", { code: "KeyA", ctrlKey: true });
		const comparedTypes = isEqual.mock.contexts.map(
			(node) => (node as Node).type.name,
		);
		expect(comparedTypes).not.toContain("paragraph");
	});

	it("makes a version from outside an undo step, whose undoing is handed over", () => {
		open([paragraph("a")]);
		editor.update(createFileOfBlocks([paragraph("a"), paragraph("b")]));
		expect(editor.stepHistory("undo")).toBe(true);
		expect(committedWords()).toEqual([["a"]]);
	});

	it("holds everything back while a word is composed, and hands over at its end", async () => {
		open([paragraph("a")]);
		compose("compositionstart");
		await write(0, "ab");
		await write(0, "abc");
		expect(onCommit).not.toHaveBeenCalled();
		await endComposition();
		expect(committedWords()).toEqual([["abc"]]);
	});

	it("hands over nothing at the end of a composition that left nothing", async () => {
		open([paragraph("a")]);
		compose("compositionstart");
		await endComposition();
		expect(onCommit).not.toHaveBeenCalled();
	});
});

describe("createPageEditor: a version that comes while a word is composed", () => {
	const startWriting = async () => {
		open([paragraph("a"), paragraph("b")]);
		compose("compositionstart");
		await write(0, "mine");
	};

	it("waits for the end, and what was written goes into it", async () => {
		await startWriting();
		editor.update(createFileOfBlocks([paragraph("a"), paragraph("b", "they")]));
		expect(shownWords()).toEqual(["mine", "b"]);
		await endComposition();
		expect(shownWords()).toEqual(["mine", "they"]);
		expect(committedWords()).toEqual([["mine", "they"]]);
		expect(onInputLost).not.toHaveBeenCalled();
	});

	it("takes the place of what was written over it, and says so", async () => {
		await startWriting();
		editor.update(createFileOfBlocks([paragraph("a", "they"), paragraph("b")]));
		await endComposition();
		expect(shownWords()).toEqual(["they", "b"]);
		expect(onCommit).not.toHaveBeenCalled();
		expect(onInputLost).toHaveBeenCalledOnce();
	});

	it("is taken in when nothing was written, for the next letter not to undo it", async () => {
		open([paragraph("a")]);
		compose("compositionstart");
		editor.update(createFileOfBlocks([paragraph("a", "they")]));
		await endComposition();
		expect(shownWords()).toEqual(["they"]);
		expect(onCommit).not.toHaveBeenCalled();
		expect(onInputLost).not.toHaveBeenCalled();
	});

	it("gives way to the last one, and is dropped for the one the page handed over", async () => {
		const file = open([paragraph("a")]);
		const they = createFileOfBlocks([paragraph("a", "they")]);
		const last = createFileOfBlocks([paragraph("a", "last")]);
		compose("compositionstart");
		editor.update(they);
		editor.update(last);
		await endComposition();
		expect(shownWords()).toEqual(["last"]);

		compose("compositionstart");
		editor.update(they);
		editor.update(last);
		await endComposition();
		expect(shownWords()).toEqual(["last"]);

		compose("compositionstart");
		editor.update(file);
		// A copy, as a host sends one that keeps it in another process.
		editor.acknowledge(structuredClone(last));
		await endComposition();
		expect(shownWords()).toEqual(["last"]);
	});
});

describe("createPageEditor: what waits for the end of a composition", () => {
	it("puts in what was pasted, in order, whether or not a word came of it", async () => {
		open([paragraph("a", "")]);
		compose("compositionstart");
		expect(paste("one ").defaultPrevented).toBe(true);
		paste("two");
		expect(shownWords()).toEqual([""]);
		await endComposition();
		expect(shownWords()).toEqual(["one two"]);
		expect(committedWords()).toEqual([["one "], ["one two"]]);
	});

	it("stops the writing once the word is handed over", async () => {
		open([paragraph("a", "")]);
		editor.focus();
		compose("compositionstart");
		await write(0, "one");
		editor.setViewOnly(true);
		expect(surface().getAttribute("contenteditable")).toBe("true");
		await endComposition();
		expect(committedWords()).toEqual([["one"]]);
		expect(surface().getAttribute("contenteditable")).toBe("false");
	});

	it("refuses to undo, and names the paragraph it is in", async () => {
		open([paragraph("a", "")]);
		press("Enter");
		const version = editor.readVersion();
		paste("one");
		compose("compositionstart");
		expect(editor.canStepHistory("undo")).toBe(false);
		expect(editor.stepHistory("undo")).toBe(false);
		expect(editor.revertTo(version)).toBe(false);
		send(
			new InputEvent("beforeinput", {
				inputType: "historyUndo",
				cancelable: true,
				isComposing: true,
			}),
		);
		expect(onHistoryRequest).not.toHaveBeenCalled();
		const composedId = readPage(onCommit.mock.lastCall![0])!.children[1].id;
		expect(editor.readComposedId()).toBe(composedId);
		await endComposition();
		expect(editor.canStepHistory("undo")).toBe(true);
		expect(editor.readComposedId()).toBeNull();
	});

	// WebKit sends no `compositionend` for a focus a script takes away.
	it.each([
		["the focus gone", () => surface().blur(), "true"],
		["the page made to be only read", () => editor.setViewOnly(true), "false"],
	])(
		"takes %s for the end of the word",
		async (_what, interrupt, editableAfter) => {
			open([paragraph("a", "")]);
			editor.focus();
			compose("compositionstart");
			await write(0, "one");
			interrupt();
			await waitForTimers();
			expect(committedWords()).toEqual([["one"]]);
			expect(surface().getAttribute("contenteditable")).toBe(editableAfter);
		},
	);

	it("forgets it all when another page is loaded", async () => {
		open([paragraph("a")]);
		editor.focus();
		compose("compositionstart");
		paste("one");
		// What ends the composition in the browser, which would go on in the next page.
		const onBlur = vi.fn();
		surface().addEventListener("blur", onBlur);
		editor.update(createFileOfBlocks([paragraph("a", "they")]));
		editor.load(createFileOfBlocks([paragraph("b")]));
		await endComposition();
		expect(shownWords()).toEqual(["b"]);
		expect(onCommit).not.toHaveBeenCalled();
		expect(editor.canStepHistory("undo")).toBe(false);
		expect(onBlur).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(surface());
	});
});

describe("createPageEditor: the history", () => {
	it("takes back letters by the stretch, which ends with a second's pause", () => {
		const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
		open([paragraph("a")]);
		press("Enter", { shiftKey: true });
		now.mockReturnValue(10_900);
		press("Enter", { shiftKey: true });
		now.mockReturnValue(12_000);
		press("Enter", { shiftKey: true });
		now.mockRestore();
		const [first, second, third] = onCommit.mock.calls.map(([, key]) => key);
		expect(second).toBe(first);
		expect(third).not.toBe(first);
		const words = committedWords();
		editor.stepHistory("undo");
		expect(committedWords().at(-1)).toEqual(words[1]);
		editor.stepHistory("undo");
		expect(committedWords().at(-1)).toEqual(["a"]);
	});

	it("goes 500 steps back", () => {
		open([paragraph("a")]);
		for (let step = 0; step < 600; step++) {
			paste("x");
		}
		let undoneCount = 0;
		while (editor.stepHistory("undo")) {
			undoneCount++;
		}
		// ProseMirror lets go of the oldest a few at a time.
		expect(undoneCount).toBeGreaterThanOrEqual(500);
		expect(undoneCount).toBeLessThanOrEqual(520);
	});

	it("goes back to a version as one change, and only where it can be reached", () => {
		open([paragraph("a", "")]);
		const version = editor.readVersion();
		expect(editor.revertTo(version)).toBe(true);
		paste("one");
		paste("two");
		const later = editor.readVersion();
		onCommit.mockClear();
		expect(editor.revertTo(version)).toBe(true);
		expect(committedWords()).toEqual([[""]]);
		expect(onCommit.mock.lastCall![1]).toBeNull();

		// Undone past, and on another branch.
		expect(editor.revertTo(later)).toBe(false);
		expect(shownWords()).toEqual([""]);
		expect(onCommit).toHaveBeenCalledOnce();
		expect([editor.stepHistory("redo"), editor.stepHistory("redo")]).toEqual([
			true,
			true,
		]);
		expect(shownWords()).toEqual(["onetwo"]);

		editor.stepHistory("undo");
		paste("other");
		onCommit.mockClear();
		expect(editor.revertTo(later)).toBe(false);
		expect(shownWords()).toEqual(["oneother"]);
		expect(onCommit).not.toHaveBeenCalled();
	});

	it.each([
		["the key", () => press("z", { code: "KeyZ", ctrlKey: true })],
		[
			"the browser's own menu",
			() =>
				send(
					new InputEvent("beforeinput", {
						inputType: "historyUndo",
						cancelable: true,
					}),
				),
		],
	])(
		"asks the host first for %s, and undoes by itself without one",
		(_way, undo) => {
			open([paragraph("a", "")]);
			paste("one");
			onHistoryRequest.mockReturnValueOnce(true);
			expect(undo().defaultPrevented).toBe(true);
			expect(onHistoryRequest).toHaveBeenCalledExactlyOnceWith("undo");
			expect(shownWords()).toEqual(["one"]);
			undo();
			expect(shownWords()).toEqual([""]);
		},
	);

	it("is out of reach on a page only read", () => {
		open([paragraph("a", "")]);
		paste("one");
		editor.setViewOnly(true);
		expect(editor.canStepHistory("undo")).toBe(false);
		expect(editor.stepHistory("undo")).toBe(false);
	});
});

describe("createPageEditor: the caret of a page opened", () => {
	it("goes to the first paragraph in sight, asking the browser about none after it", () => {
		open([
			paragraph("a"),
			createUnknownBlock("x", "chart"),
			paragraph("b"),
			paragraph("c"),
			paragraph("d"),
		]);
		const measured: string[] = [];
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
			function (this: Element) {
				const index = [...surface().children].indexOf(this);
				measured.push(this.textContent);
				return new DOMRect(0, index * 20, 100, 20);
			},
		);
		// Finds an element by going through those before it.
		const findElement = vi.spyOn(EditorView.prototype, "nodeDOM");
		editor.placeCaretInSight(50);
		expect(measured).toEqual(["a", "b", "c"]);
		expect(findElement).not.toHaveBeenCalled();
		paste("here ");
		expect(shownWords()).toEqual(["a", "", "b", "here c", "d"]);
	});

	it("goes to the last paragraph where none starts in sight", () => {
		open([paragraph("a"), paragraph("b"), createUnknownBlock("x", "chart")]);
		editor.placeCaretInSight(50);
		paste("here ");
		expect(shownWords()).toEqual(["a", "here b", ""]);
	});
});

describe("createPageEditor: selecting blocks", () => {
	const open3 = () =>
		open([paragraph("a"), createUnknownBlock("x", "chart"), paragraph("b")]);
	const markedElements = () =>
		[...surface().children].map((element) =>
			element.hasAttribute("data-selected"),
		);

	it("marks them, and leaves the caret and the document alone", () => {
		open3();
		expect(editor.select(["b", "gone", "b", "x", "page"])).toEqual([
			"gone",
			"page",
		]);
		expect(editor.readSelectedIds()).toEqual(["x", "b"]);
		expect(markedElements()).toEqual([false, true, true]);
		press("Enter");
		expect(shownWords()).toEqual(["", "a", "", "b"]);
		expect(editor.readSelectedIds()).toEqual([]);
		expect(markedElements()).toEqual([false, false, false, false]);
	});

	it("leaves no mark on the same blocks loaded again", () => {
		const loadedAgain = structuredClone(open3());
		editor.select(["a", "x"]);
		editor.load(loadedAgain);
		expect(markedElements()).toEqual([false, false, false]);
	});

	it("makes a selection of text a caret, but not for the blocks it is in already", () => {
		open3();
		press("a", { code: "KeyA", ctrlKey: true });
		expect(editor.readSelectedIds()).toEqual(["a", "x", "b"]);
		editor.select(["x", "b", "a"]);
		expect(markedElements()).toEqual([false, false, false]);
		editor.select(["a"]);
		editor.select([]);
		expect(editor.readSelectedIds()).toEqual([]);
	});

	it("marks a block of every type without having it drawn anew, and one drawn anew again", async () => {
		open([
			paragraph("a"),
			createParagraph("c", { kind: "code", text: "c" }),
			createUnknownBlock("x", "chart"),
		]);
		await waitForTimers();
		const elements = [...surface().children];
		// A mark ProseMirror does not pass over has it draw the block, which is marked, and
		// draw it again, for ever.
		const { updateState } = EditorView.prototype;
		let updateCount = 0;
		vi.spyOn(EditorView.prototype, "updateState").mockImplementation(function (
			this: EditorView,
			state,
		) {
			if (updateCount++ < 20) {
				updateState.call(this, state);
			}
		});
		editor.select(["a", "c", "x"]);
		await waitForTimers();
		expect(updateCount).toBe(1);
		expect(markedElements()).toEqual([true, true, true]);
		expect([...surface().children]).toEqual(elements);
		expect(editor.readSelectedIds()).toEqual(["a", "c", "x"]);

		elements[1].setAttribute("title", "written by something else");
		await waitForTimers();
		expect(surface().children[1]).not.toBe(elements[1]);
		expect(markedElements()).toEqual([true, true, true]);
		editor.select([]);
		expect(markedElements()).toEqual([false, false, false]);
	});

	it("keeps the marks over a change from outside, but for a block gone", () => {
		open3();
		editor.select(["a", "b"]);
		editor.update(createFileOfBlocks([paragraph("z"), paragraph("b", "they")]));
		expect(editor.readSelectedIds()).toEqual(["b"]);
		expect(markedElements()).toEqual([false, true]);
	});

	it("selects nothing on a page only read, and drops what was", () => {
		open3();
		editor.select(["a"]);
		editor.setViewOnly(true);
		expect(editor.readSelectedIds()).toEqual([]);
		expect(markedElements()).toEqual([false, false, false]);
		expect(editor.select(["a", "a"])).toEqual(["a"]);
		editor.setViewOnly(false);
		expect(editor.readSelectedIds()).toEqual([]);
	});

	it("tells of the selected blocks and of the paper", () => {
		const file = open([paragraph("a", "")]);
		editor.select(["a"]);
		expect(lastSummary()).toMatchObject({
			selectedIds: ["a"],
			background: null,
		});
		editor.update({ ...file, background: "#fef3c7" });
		expect(lastSummary()).toMatchObject({
			selectedIds: ["a"],
			background: "#fef3c7",
		});
		editor.stepHistory("undo");
		expect(lastSummary()).toMatchObject({ selectedIds: [], background: null });
	});
});

describe("createPageEditor: what is told of the page", () => {
	it("is told for the first letter typed, and for none after it", async () => {
		open([paragraph("a", "")]);
		await write(0, "o");
		expect(onSummaryChange).toHaveBeenCalled();
		onSummaryChange.mockClear();
		await write(0, "on");
		await write(0, "one");
		expect(onSummaryChange).not.toHaveBeenCalled();
	});

	it("says the kind of what is touched, the numbers and the steps there are", () => {
		open([
			createParagraph("a", { kind: "heading1", text: "a" }),
			paragraph("b"),
			createUnknownBlock("c", "chart"),
		]);
		expect(lastSummary()).toMatchObject({
			paragraphKind: { kind: "single", value: "heading1" },
			hasHeadingNumbers: false,
			canUndo: false,
			canRedo: false,
		});
		press("a", { code: "KeyA", ctrlKey: true });
		expect(lastSummary().paragraphKind).toEqual({
			kind: "mixed",
			values: ["heading1", "body"],
		});
		editor.toggleHeadingNumbers();
		expect(lastSummary()).toMatchObject({
			hasHeadingNumbers: true,
			canUndo: true,
		});
		editor.requestHistoryStep("undo");
		expect(lastSummary()).toMatchObject({
			hasHeadingNumbers: false,
			canUndo: false,
			canRedo: true,
		});
	});

	it("says the caret's kind where a page is opened further down", () => {
		open([
			createParagraph("a", { kind: "heading1", text: "a" }),
			paragraph("b"),
		]);
		surface().children[0].getBoundingClientRect = () => new DOMRect(0, -50);
		editor.placeCaretInSight(0);
		expect(lastSummary().paragraphKind).toEqual({
			kind: "single",
			value: "body",
		});
	});

	it("has the selected letters while they can be styled", async () => {
		open([paragraph("a")]);
		expect(lastSummary().selectedText).toBeNull();
		press("a", { code: "KeyA", ctrlKey: true });
		expect(lastSummary().selectedText?.styles.fontWeight).toEqual({
			kind: "single",
			value: "normal",
		});
		compose("compositionstart");
		expect(lastSummary().selectedText).toBeNull();
		// What was selected gave way to the word.
		await endComposition();
		paste("b");
		press("a", { code: "KeyA", ctrlKey: true });
		expect(lastSummary().selectedText).not.toBeNull();
		editor.setViewOnly(true);
		expect(lastSummary().selectedText).toBeNull();
	});

	it("says whether the selected letters are those the link was asked for, whatever changes around them", () => {
		open([paragraph("a", "one two"), paragraph("b")]);
		editor.focus();
		getSelection()!.setBaseAndExtent(textOf(0), 4, textOf(0), 7);
		document.dispatchEvent(new Event("selectionchange"));
		expect(lastSummary().selectedText!.isLinkTarget).toBe(false);
		editor.requestLink();
		const { isLinkTarget, revision } = lastSummary().selectedText!;
		expect(isLinkTarget).toBe(true);
		editor.update(
			createFileOfBlocks([paragraph("a", "zero one two"), paragraph("c")]),
		);
		expect(lastSummary().selectedText!.isLinkTarget).toBe(true);
		expect(lastSummary().selectedText!.revision).toBeGreaterThan(revision);
		editor.update(
			createFileOfBlocks([paragraph("a", "zero one tw"), paragraph("c")]),
		);
		expect(lastSummary().selectedText?.isLinkTarget).toBe(false);
	});
});

describe("createPageEditor: formatting", () => {
	const HIGHLIGHT_KEY = { code: "KeyH", ctrlKey: true, shiftKey: true };
	const selectAll = () => {
		press("a", { code: "KeyA", ctrlKey: true });
	};
	const lastRuns = () => {
		const [file] = onCommit.mock.lastCall!;
		return readPage(file)!.children.map(
			(block) => (block as { text?: unknown }).text,
		);
	};

	it("makes a symbol and a space typed the kind they stand for, as a step of its own", async () => {
		open([paragraph("a", "")]);
		await write(0, "# ");
		expect(lastSummary().paragraphKind).toMatchObject({ value: "heading1" });
		expect(onCommit.mock.calls.map(([, key]) => key === null)).toEqual([
			false,
			true,
		]);
		editor.requestHistoryStep("undo");
		expect(shownWords()).toEqual(["# "]);
		expect(lastSummary().paragraphKind).toMatchObject({ value: "body" });
		await write(0, "# x");
		expect(shownWords()).toEqual(["# x"]);
	});

	it("makes a symbol that was composed its kind, and none that is pasted", async () => {
		open([paragraph("a", "")]);
		compose("compositionstart");
		await write(0, "＃　");
		await endComposition();
		expect(lastSummary().paragraphKind).toMatchObject({ value: "heading1" });
		expect(onCommit).toHaveBeenCalledTimes(2);
		editor.destroy();
		container.replaceChildren();
		open([paragraph("a", "")]);
		paste("# ");
		expect(lastSummary().paragraphKind).toMatchObject({ value: "body" });
	});

	it("waits for the end of a composition with what the pills ask for", async () => {
		open([paragraph("a", "")]);
		compose("compositionstart");
		await write(0, "ab");
		editor.setParagraphKind("quote");
		expect(surface().children[0].textContent).toBe("ab");
		expect(onCommit).not.toHaveBeenCalled();
		await endComposition();
		expect(committedWords()).toEqual([["ab"], ["ab"]]);
		expect(lastSummary().paragraphKind).toMatchObject({ value: "quote" });
	});

	it("takes in what was asked for while a word was composed, the page only read by its end, and nothing asked for since", async () => {
		open([paragraph("a", "")]);
		compose("compositionstart");
		await write(0, "ab");
		paste("c");
		editor.setParagraphKind("quote");
		editor.toggleHeadingNumbers();
		editor.setViewOnly(true);
		paste("d");
		editor.setParagraphKind("title");
		await waitForTimers();
		expect(wordsOf(onCommit.mock.lastCall![0])).toEqual(["abc"]);
		expect(shownWords()).toEqual(["abc"]);
		expect(lastSummary()).toMatchObject({
			paragraphKind: { value: "quote" },
			hasHeadingNumbers: true,
		});
		expect(surface().getAttribute("contenteditable")).toBe("false");
	});

	it("changes nothing on a page only read", () => {
		open([paragraph("a")], true);
		editor.setParagraphKind("quote");
		editor.toggleHeadingNumbers();
		editor.applyStyleIntent({ kind: "code", on: true });
		editor.toggleTextFormat("bold");
		editor.requestLink();
		expect(onCommit).not.toHaveBeenCalled();
		expect(onLinkRequest).not.toHaveBeenCalled();
	});

	it("highlights by the key in the first color, then in the one last picked", () => {
		open([paragraph("a")]);
		selectAll();
		press("H", HIGHLIGHT_KEY);
		const [firstPreset, , blue] = HIGHLIGHT_PRESET_COLORS;
		expect(lastRuns()).toEqual([[{ text: "a", highlight: firstPreset.value }]]);
		editor.applyStyleIntent({ kind: "highlight", color: blue.value });
		press("H", HIGHLIGHT_KEY);
		expect(lastRuns()).toEqual(["a"]);
		press("H", HIGHLIGHT_KEY);
		expect(lastRuns()).toEqual([[{ text: "a", highlight: blue.value }]]);
	});

	it("asks for the link of the selected letters by the key, and with a caret in none for nothing", () => {
		open([paragraph("a")]);
		press("k", { code: "KeyK", ctrlKey: true });
		expect(onLinkRequest).not.toHaveBeenCalled();
		selectAll();
		press("k", { code: "KeyK", ctrlKey: true });
		expect(onLinkRequest).toHaveBeenCalledOnce();
		expect(lastSummary().selectedText!.isLinkTarget).toBe(true);
	});

	it("reads the selected letters whole for the link alone, while its field is open", () => {
		const readText = vi.spyOn(Node.prototype, "textBetween");
		open([paragraph("a", "one"), paragraph("b")]);
		selectAll();
		press("ArrowLeft", { shiftKey: true });
		expect(readText).not.toHaveBeenCalled();
		editor.requestLink();
		editor.showLinkStretch(true);
		readText.mockClear();
		editor.update(createFileOfBlocks([paragraph("a", "one"), paragraph("c")]));
		expect(readText).toHaveBeenCalled();
		editor.showLinkStretch(false);
		readText.mockClear();
		editor.update(createFileOfBlocks([paragraph("a", "one"), paragraph("d")]));
		expect(readText).not.toHaveBeenCalled();
	});

	it("tells of no selected letters and selects no link while no menu could be shown", () => {
		const link = "https://example.com/";
		open([
			createParagraph("a", { text: [{ text: "one", link }] }),
			createParagraph("b", { text: [{ text: "\n", link }] }),
		]);
		editor.setTextMenuOffered(false);
		editor.focus();
		press("k", { code: "KeyK", ctrlKey: true });
		expect(editor.readSelectedIds()).toEqual([]);
		selectAll();
		expect(lastSummary()).toMatchObject({
			selectedIds: ["a", "b"],
			selectedText: null,
		});
		editor.setTextMenuOffered(true);
		expect(lastSummary().selectedText).not.toBeNull();
		// A link on a line break alone has no letters to style.
		getSelection()!.collapse(surface().children[1], 0);
		document.dispatchEvent(new Event("selectionchange"));
		press("k", { code: "KeyK", ctrlKey: true });
		expect(editor.readSelectedIds()).toEqual([]);
		expect(onLinkRequest).not.toHaveBeenCalled();
	});

	it("draws the selected text as selected while asked to, without a change of the page", () => {
		open([paragraph("a")]);
		selectAll();
		onSummaryChange.mockClear();
		const stretch = () =>
			surface().querySelector("[data-link-stretch]")?.textContent;
		editor.showLinkStretch(true);
		expect(stretch()).toBe("a");
		editor.showLinkStretch(false);
		expect(stretch()).toBeUndefined();
		expect(onSummaryChange).not.toHaveBeenCalled();
	});
});

describe("createPageEditor: what is brought in", () => {
	it("leaves the page and what is selected alone for shapes of a canvas and for no text", () => {
		open([paragraph("a")]);
		press("a", { code: "KeyA", ctrlKey: true });
		const version = editor.readVersion();
		for (const text of [
			"",
			JSON.stringify({ __type: "jiscribe-canvas-clipboard", version: 1 }),
		]) {
			expect(paste(text).defaultPrevented).toBe(true);
			expect(editor.readVersion()).toBe(version);
			expect(editor.readSelectedIds()).toEqual(["a"]);
		}
		// Text that only speaks of one.
		paste('"jiscribe-canvas-clipboard"');
		expect(shownWords()).toEqual(['"jiscribe-canvas-clipboard"']);
	});

	it("takes nothing on a page only read", () => {
		open([paragraph("a")], true);
		expect(paste("one").defaultPrevented).toBe(false);
		expect(shownWords()).toEqual(["a"]);
	});
});

describe("createPageEditor: keys", () => {
	it.each([
		["Tab", {}],
		["Tab", { shiftKey: true }],
		["b", { code: "KeyB", ctrlKey: true }],
		["i", { code: "KeyI", ctrlKey: true }],
		["u", { code: "KeyU", ctrlKey: true }],
	])(
		"takes %s %o, which does nothing yet, from the browser and the host",
		(key, init) => {
			open([paragraph("a")]);
			const hostListener = vi.fn();
			container.addEventListener("keydown", hostListener);
			expect(press(key, init).defaultPrevented).toBe(true);
			expect(hostListener).not.toHaveBeenCalled();
			expect(onCommit).not.toHaveBeenCalled();
		},
	);

	it("leaves the others to them", () => {
		open([paragraph("a")]);
		const hostListener = vi.fn();
		container.addEventListener("keydown", hostListener);
		expect(press("s", { code: "KeyS", ctrlKey: true }).defaultPrevented).toBe(
			false,
		);
		expect(press("Tab", { ctrlKey: true }).defaultPrevented).toBe(false);
		expect(hostListener).toHaveBeenCalledTimes(2);
	});

	describe("that delete", () => {
		const pressOn = (
			userAgent: string,
			key: string,
			init: KeyboardEventInit,
			offset: number,
		) => {
			vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
			open([paragraph("a"), paragraph("b"), paragraph("c")]);
			editor.focus();
			// The caret stands in the second paragraph.
			getSelection()!.collapse(surface().children[1].firstChild, offset);
			document.dispatchEvent(new Event("selectionchange"));
			const { defaultPrevented } = press(key, init);
			return { defaultPrevented, words: shownWords() };
		};
		const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
		const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
		const keyH = { code: "KeyH", ctrlKey: true };
		const keyD = { code: "KeyD", ctrlKey: true };

		it.each([
			["h", keyH, 0, ["ab", "c"]],
			["d", keyD, 1, ["a", "bc"]],
		])("Ctrl+%s joins on a Mac", (key, init, offset, words) => {
			expect(pressOn(MAC, key, init, offset)).toEqual({
				defaultPrevented: true,
				words,
			});
		});

		it.each([
			["Ctrl+h is no such key on Windows", "h", keyH, 0],
			["Ctrl+d is no such key on Windows", "d", keyD, 1],
			[
				"Shift+Delete, the cut of Windows, is none",
				"Delete",
				{ shiftKey: true },
				1,
			],
		])("%s", (_what, key, init, offset) => {
			expect(pressOn(WINDOWS, key, init, offset)).toEqual({
				defaultPrevented: false,
				words: ["a", "b", "c"],
			});
		});
	});

	it("keeps the browser from formatting by a menu of its own", () => {
		open([paragraph("a")]);
		expect(
			send(
				new InputEvent("beforeinput", {
					inputType: "formatBold",
					cancelable: true,
				}),
			).defaultPrevented,
		).toBe(true);
	});

	it("leaves the text by Escape", () => {
		open([paragraph("a")]);
		press("Escape");
		expect(onLeave).toHaveBeenCalledOnce();
	});
});
