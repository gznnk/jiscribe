import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	command,
	createFile,
	cxOf,
	docOf,
	fileDoc,
	fileTestRegistries,
	FRAME_ID,
	frameDocOf,
	frameHolding,
	nestedCanvasContentCache,
	onOpened,
	onOuter,
	openedStateOf,
	openFrame,
	rect,
	reduceFile,
	select,
} from "./support/fileTestKit";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { readCachedSnapshotDoc } from "../../history/readCachedSnapshotDoc";
import type { CanvasAction } from "../../reducer/CanvasActions";
import type { CanvasFileAction, CanvasFileState } from "../CanvasFileTypes";

/** The document a save would write, and what the opened one resolves to. */
const savedDocOf = (file: CanvasFileState): CanvasDoc =>
	readCachedSnapshotDoc(
		file.outer.history.present,
		fileTestRegistries.objectMapper,
		"file",
	);

const nudgeInner = (file: CanvasFileState, id = "inner-1"): CanvasFileState =>
	reduceFile(file, onOpened(select(id)), onOpened(command("move-right-large")));

/** A frame holding a rect with text to style. */
const docWithInnerText = docOf([
	frameHolding([{ ...(rect("inner-1", 0, 0) as object), text: "hello" }]),
]);

/** A click on an item of the selection's floating menu, named by its data-action. */
const pressMenuItem = (targetAction: string): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type: "click",
			button: 0,
			targetKind: "menu",
			targetId: "object-menu",
			targetAction,
			last: { x: 0, y: 0 },
			clientLast: { x: 0, y: 0 },
			delta: { x: 0, y: 0 },
			clientDelta: { x: 0, y: 0 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		},
	}) as unknown as CanvasAction;

/** What useSyncExternalDoc dispatches for a document the host hands in. */
const syncWith = (doc: CanvasDoc): CanvasFileAction =>
	onOuter({
		type: "SYNC_EXTERNAL",
		payload: canvasToState(
			doc,
			fileTestRegistries.objectMapper,
			fileTestRegistries.objectContentResizer,
		),
		doc,
	});

describe("canvasFileReducer: opening", () => {
	it("maps the frame's document onto a state of its own, leaving the file's as it was", () => {
		const file = createFile();
		const openedFile = openFrame(file);

		expect(Object.keys(openedStateOf(openedFile).objects)).toEqual([
			"inner-1",
			"inner-2",
		]);
		expect(openedStateOf(openedFile).isNestedCanvas).toBe(true);
		expect(openedStateOf(openedFile).selection.objectIds).toEqual([]);
		expect(openedFile.outer.objects).toBe(file.outer.objects);
		expect(openedFile.outer.history).toBe(file.outer.history);
		expect(openedFile.outer.fileRequest).toBeNull();
	});

	it("starts from the very objects the frame draws, an edit renewing only its own", () => {
		const opened = openFrame(createFile());
		expect(openedStateOf(opened).objects).toBe(
			nestedCanvasContentCache.readContent(frameDocOf(opened)).objects,
		);

		const edited = reduceFile(
			opened,
			onOpened(select("inner-1")),
			onOpened(command("move-right")),
		);
		expect(openedStateOf(edited).objects["inner-1"]).not.toBe(
			openedStateOf(opened).objects["inner-1"],
		);
		expect(openedStateOf(edited).objects["inner-2"]).toBe(
			openedStateOf(opened).objects["inner-2"],
		);
	});

	it("counts the opening, so the second one is told apart from the first", () => {
		const reopenedFile = openFrame(
			reduceFile(openFrame(createFile()), onOpened(command("closeCanvas"))),
		);
		expect(reopenedFile.opened?.openKey).toBe(2);

		const afterStaleAction = reduceFile(
			reopenedFile,
			onOpened(select("inner-1"), 1),
		);
		expect(afterStaleAction).toBe(reopenedFile);
	});

	it("frames the whole content, never larger than life", () => {
		const { viewport } = openedStateOf(openFrame(createFile()));
		// 140 × 40 of content on an 800 × 600 screen.
		expect(viewport).toEqual({
			zoom: 1,
			minX: 70 - 400,
			minY: 20 - 300,
			width: 800,
			height: 600,
		});

		const wide = docOf([frameHolding([rect("inner-1", 0, 0, 4000)])]);
		expect(
			openedStateOf(openFrame(createFile(wide))).viewport.zoom,
		).toBeLessThan(1);
	});

	it("starts an empty document at the origin", () => {
		const { viewport } = openedStateOf(
			openFrame(createFile(docOf([frameHolding([])]))),
		);
		expect(viewport.zoom).toBe(1);
		expect(viewport.minX).toBeLessThan(0);
		expect(viewport.minY).toBeLessThan(0);
	});

	it("puts away what was under way on the file's own screen", () => {
		const file = createFile();
		const openedFile = reduceFile(
			{
				...file,
				outer: {
					...file.outer,
					selection: { objectIds: [FRAME_ID], part: null },
					isOtherShapesPopoverOpen: true,
					inertialScrolling: true,
				},
			},
			onOuter(command("openCanvas")),
		);
		expect(openedFile.opened).not.toBeNull();
		expect(openedFile.outer.isOtherShapesPopoverOpen).toBe(false);
		expect(openedFile.outer.inertialScrolling).toBe(false);
	});

	it("opens nothing for an object that is no canvas", () => {
		const file = reduceFile(createFile(), onOuter(select("outer-rect")));
		expect(reduceFile(file, onOuter(command("openCanvas")))).toBe(file);
	});
});

describe("canvasFileReducer: editing the opened canvas", () => {
	it("makes one edit of the file of it, one entry and one save request", () => {
		const openedFile = openFrame(createFile());
		const editedFile = nudgeInner(openedFile);

		const { outer } = editedFile;
		expect(outer.history.past).toHaveLength(1);
		expect(outer.saveRequest.version).toBe(
			openedFile.outer.saveRequest.version + 1,
		);
		expect(openedStateOf(editedFile).history).toBe(outer.history);
		const nestedRect = frameDocOf(editedFile).root[0] as unknown as {
			x: number;
		};
		expect(nestedRect.x).toBe(10);
		expect(savedDocOf(editedFile).root[1]).toMatchObject({
			id: FRAME_ID,
			doc: { root: [{ id: "inner-1", x: 10 }, { id: "inner-2" }] },
		});
	});

	it("keeps every other object of the file the same reference", () => {
		const openedFile = openFrame(createFile());
		const { objects } = nudgeInner(openedFile).outer;
		expect(objects["outer-rect"]).toBe(openedFile.outer.objects["outer-rect"]);
	});

	it("keeps a run of nudges one entry", () => {
		const editedFile = reduceFile(
			nudgeInner(openFrame(createFile())),
			onOpened(command("move-right-large")),
			onOpened(command("move-right-large")),
		);
		expect(editedFile.outer.history.past).toHaveLength(1);
		expect(cxOf(openedStateOf(editedFile), "inner-1")).toBe(20 + 30);
		expect(savedDocOf(editedFile).root[1]).toMatchObject({
			doc: { root: [{ x: 30 }, {}] },
		});
	});

	it("leaves the file's own document alone for a selection and a camera move", () => {
		const openedFile = openFrame(createFile());
		const movedFile = reduceFile(
			openedFile,
			onOpened(select("inner-1")),
			onOpened({ type: "SET_CAMERA", camera: { minX: 5, minY: 5, zoom: 2 } }),
		);
		expect(movedFile.outer).toBe(openedFile.outer);
	});

	it("shares what was copied, both ways", () => {
		const copiedFile = reduceFile(
			openFrame(createFile()),
			onOpened(select("inner-1")),
			onOpened(command("copy")),
		);
		expect(copiedFile.outer.internalClipboard).not.toBeNull();
		expect(copiedFile.outer.internalClipboard).toBe(
			openedStateOf(copiedFile).internalClipboard,
		);

		const reopenedFile = openFrame(
			reduceFile(copiedFile, onOpened(command("closeCanvas"))),
		);
		expect(openedStateOf(reopenedFile).internalClipboard).toBe(
			copiedFile.outer.internalClipboard,
		);
	});

	it("shares the highlight color last picked, both ways", () => {
		const file = createFile(docWithInnerText);
		const openedFile = openFrame({
			...file,
			outer: { ...file.outer, lastHighlightColor: "#3b82f680" },
		});
		const highlightedFile = reduceFile(
			openedFile,
			onOpened(select("inner-1")),
			onOpened(command("toggleHighlight")),
		);
		expect(frameDocOf(highlightedFile).root[0]).toMatchObject({
			text: [{ text: "hello", highlight: "#3b82f680" }],
		});

		const pickedFile = reduceFile(
			highlightedFile,
			onOpened(pressMenuItem("set:highlight:#22c55e80")),
		);
		expect(pickedFile.outer.lastHighlightColor).toBe("#22c55e80");
	});

	it("keeps the link field asked for on the screen it was asked for on", () => {
		const askedFile = reduceFile(
			openFrame(createFile(docWithInnerText)),
			onOpened(select("inner-1")),
			onOpened(command("editLink")),
		);
		expect(openedStateOf(askedFile).objectMenuOpenId).toBe("link");
		expect(openedStateOf(askedFile).linkFieldFocusRequest).not.toBeNull();
		expect(askedFile.outer.objectMenuOpenId).toBeNull();
		expect(askedFile.outer.linkFieldFocusRequest).toBeNull();
	});
});

describe("canvasFileReducer: leaving", () => {
	it("goes back to the file with the frame selected, what was committed kept", () => {
		const leftFile = reduceFile(
			nudgeInner(openFrame(createFile())),
			onOpened(command("closeCanvas")),
		);
		expect(leftFile.opened).toBeNull();
		expect(leftFile.outer.selection.objectIds).toEqual([FRAME_ID]);
		expect(frameDocOf(leftFile).root[0]).toMatchObject({ x: 10 });
	});

	it("commits a text being edited first", () => {
		const editingFile = reduceFile(
			openFrame(createFile()),
			onOpened(select("inner-1")),
			onOpened(command("start-text-edit")),
			onOpened({ type: "UPDATE_TEXT_EDIT", text: "typed" }),
		);
		expect(openedStateOf(editingFile).mode.kind).toBe("textEdit");

		const leftFile = reduceFile(editingFile, onOpened(command("closeCanvas")));
		expect(leftFile.opened).toBeNull();
		expect(frameDocOf(leftFile).root[0]).toMatchObject({
			text: "typed",
		});
		expect(leftFile.outer.history.past).toHaveLength(1);
	});

	it("takes Escape one step at a time: the selection, then the canvas", () => {
		const selectedFile = reduceFile(
			openFrame(createFile()),
			onOpened(select("inner-1")),
		);
		expect(reduceFile(selectedFile, onOpened(command("escapeCanvas")))).toBe(
			selectedFile,
		);

		const clearedFile = reduceFile(
			selectedFile,
			onOpened(command("escapeSelection")),
		);
		expect(clearedFile.opened).not.toBeNull();
		expect(
			reduceFile(clearedFile, onOpened(command("escapeCanvas"))).opened,
		).toBeNull();
	});
});

describe("canvasFileReducer: the one history", () => {
	it("undoes and redoes an edit made in the opened canvas, staying in it", () => {
		const editedFile = nudgeInner(openFrame(createFile()));
		const undoneFile = reduceFile(editedFile, onOpened(command("undo")));

		expect(undoneFile.opened).not.toBeNull();
		expect(cxOf(openedStateOf(undoneFile), "inner-1")).toBe(20);
		expect(openedStateOf(undoneFile).selection.objectIds).toEqual(["inner-1"]);
		expect(openedStateOf(undoneFile).history).toBe(undoneFile.outer.history);
		expect(undoneFile.outer.history.future).toHaveLength(1);
		expect(undoneFile.outer.saveRequest.version).toBe(
			editedFile.outer.saveRequest.version + 1,
		);
		expect(savedDocOf(undoneFile)).toBe(fileDoc);

		const redoneFile = reduceFile(undoneFile, onOpened(command("redo")));
		expect(cxOf(openedStateOf(redoneFile), "inner-1")).toBe(30);
		expect(frameDocOf(redoneFile).root[0]).toMatchObject({ x: 10 });
	});

	it("keeps the objects an undo leaves alone the same reference", () => {
		const editedFile = nudgeInner(openFrame(createFile()));
		const undoneFile = reduceFile(editedFile, onOpened(command("undo")));
		expect(openedStateOf(undoneFile).objects["inner-2"]).toBe(
			openedStateOf(editedFile).objects["inner-2"],
		);
	});

	it("goes back to the file when the step undone was made there", () => {
		const editedFile = openFrame(
			reduceFile(
				createFile(),
				onOuter(select("outer-rect")),
				onOuter(command("move-right-large")),
			),
		);
		const undoneFile = reduceFile(editedFile, onOpened(command("undo")));
		expect(undoneFile.opened).toBeNull();
		expect(cxOf(undoneFile.outer, "outer-rect")).toBe(20);
	});

	it("goes back to the file when the undo takes the frame away", () => {
		const file = reduceFile(
			createFile(docOf([rect("outer-rect", 0, 0)])),
			syncWith(fileDoc),
		);
		const undoneFile = reduceFile(openFrame(file), onOpened(command("undo")));
		expect(undoneFile.opened).toBeNull();
		expect(undoneFile.outer.objects[FRAME_ID]).toBeUndefined();
	});

	it("undoes from the file what was edited in the canvas since left", () => {
		const leftFile = reduceFile(
			nudgeInner(openFrame(createFile())),
			onOpened(command("closeCanvas")),
			onOuter(command("undo")),
		);
		expect(leftFile.opened).toBeNull();
		expect(frameDocOf(leftFile)).toBe(
			(fileDoc.root[1] as unknown as NestedCanvasState).doc,
		);
	});

	it("reverts to an entry of the file's from inside", () => {
		const twiceEditedFile = nudgeInner(
			nudgeInner(openFrame(createFile())),
			"inner-2",
		);
		const revertedFile = reduceFile(
			twiceEditedFile,
			onOpened({
				type: "REVERT_HISTORY",
				entry: twiceEditedFile.outer.history.past[0].source,
			}),
		);
		expect(cxOf(openedStateOf(revertedFile), "inner-1")).toBe(20);
		expect(cxOf(openedStateOf(revertedFile), "inner-2")).toBe(120);
		expect(revertedFile.outer.history.future).toHaveLength(2);
	});

	it("does nothing at the end of the history", () => {
		const openedFile = openFrame(createFile());
		expect(reduceFile(openedFile, onOpened(command("undo")))).toBe(openedFile);
	});
});

describe("canvasFileReducer: a document from the host", () => {
	const docWithInnerAt = (x: number, outerX = 0): CanvasDoc =>
		docOf([
			rect("outer-rect", outerX, 0),
			frameHolding([rect("inner-1", x, 0), rect("inner-2", 100, 0)]),
		]);

	it("reaches the opened canvas when it changed there", () => {
		const syncedFile = reduceFile(
			openFrame(createFile()),
			syncWith(docWithInnerAt(60)),
		);
		expect(cxOf(openedStateOf(syncedFile), "inner-1")).toBe(80);
		expect(openedStateOf(syncedFile).history).toBe(syncedFile.outer.history);
		expect(syncedFile.outer.history.past).toHaveLength(1);
	});

	it("leaves the opened canvas as it is when it changed elsewhere", () => {
		const selectedFile = reduceFile(
			openFrame(createFile()),
			onOpened(select("inner-1")),
		);
		const syncedFile = reduceFile(
			selectedFile,
			syncWith(docWithInnerAt(0, 500)),
		);
		const openedState = openedStateOf(syncedFile);
		expect(openedState.objects).toBe(openedStateOf(selectedFile).objects);
		expect(openedState.selection.objectIds).toEqual(["inner-1"]);
		expect(cxOf(syncedFile.outer, "outer-rect")).toBe(520);

		// The frame's document is a new object of the same content: an edit after it
		// still starts from what the frame holds.
		const editedFile = reduceFile(
			syncedFile,
			onOpened(command("move-right-large")),
			onOpened(command("undo")),
		);
		expect(frameDocOf(editedFile).root[0]).toMatchObject({ x: 0 });
		expect(cxOf(editedFile.outer, "outer-rect")).toBe(520);
	});

	it("closes the canvas when its frame is gone", () => {
		const syncedFile = reduceFile(
			openFrame(createFile()),
			syncWith(docOf([rect("outer-rect", 0, 0)])),
		);
		expect(syncedFile.opened).toBeNull();
	});

	it("closes the canvas for another document, the ids it shares aside", () => {
		const loadedFile = reduceFile(
			openFrame(createFile()),
			onOuter({
				type: "LOAD_DOCUMENT",
				payload: canvasToState(
					fileDoc,
					fileTestRegistries.objectMapper,
					fileTestRegistries.objectContentResizer,
				),
				doc: fileDoc,
			}),
		);
		expect(loadedFile.opened).toBeNull();
		expect(loadedFile.outer.history.past).toEqual([]);
	});

	it("closes the canvas for the answer to an undo that changed it elsewhere", () => {
		const syncedFile = reduceFile(
			openFrame(createFile()),
			{ type: "HOST_HISTORY_REQUESTED" },
			syncWith(docWithInnerAt(0, 500)),
		);
		expect(syncedFile.opened).toBeNull();
		expect(syncedFile.awaitedHostHistoryCount).toBe(0);
	});

	it("stays for the answer to an undo that changed it there", () => {
		const syncedFile = reduceFile(
			openFrame(createFile()),
			{ type: "HOST_HISTORY_REQUESTED" },
			{ type: "HOST_HISTORY_REQUESTED" },
			syncWith(docWithInnerAt(60)),
		);
		expect(cxOf(openedStateOf(syncedFile), "inner-1")).toBe(80);
		expect(syncedFile.awaitedHostHistoryCount).toBe(1);
	});

	it("takes no later document for the answer once the person moved on", () => {
		const syncedFile = reduceFile(
			openFrame(createFile()),
			{ type: "HOST_HISTORY_REQUESTED" },
			onOpened(select("inner-1")),
			syncWith(docWithInnerAt(0, 500)),
		);
		expect(syncedFile.opened).not.toBeNull();
	});

	it("keeps the canvas open for that answer while a text is being typed", () => {
		const syncedFile = reduceFile(
			openFrame(createFile()),
			onOpened(select("inner-1")),
			onOpened(command("start-text-edit")),
			{ type: "HOST_HISTORY_REQUESTED" },
			syncWith(docWithInnerAt(0, 500)),
		);
		expect(openedStateOf(syncedFile).mode.kind).toBe("textEdit");
	});
});

describe("canvasFileReducer: both documents", () => {
	it("closes the canvas when the host turns its preview on, the typing committed", () => {
		const previewedFile = reduceFile(
			openFrame(createFile()),
			onOpened(select("inner-1")),
			onOpened(command("start-text-edit")),
			onOpened({ type: "UPDATE_TEXT_EDIT", text: "typed" }),
			onOuter({ type: "SET_HOST_VIEW_ONLY", isViewOnly: true }),
		);
		expect(previewedFile.opened).toBeNull();
		expect(previewedFile.outer.previewOwner).toBe("host");
		expect(frameDocOf(previewedFile).root[0]).toMatchObject({ text: "typed" });
	});

	it("carries a sidebar opened in the canvas back to the file", () => {
		const openedFile = openFrame(createFile());
		const toggledFile = reduceFile(
			openedFile,
			onOpened(command("toggleSidebars")),
		);
		expect(openedStateOf(toggledFile).isChromeExpanded).toBe(true);
		expect(toggledFile.outer.isChromeExpanded).toBe(true);
		expect(toggledFile.outer.propertyPanel).toBe(
			openedStateOf(toggledFile).propertyPanel,
		);
	});

	it("re-measures both when fonts arrive", () => {
		const text = (id: string): unknown => ({
			id,
			type: "text",
			x: 0,
			y: 0,
			text: "hello",
		});
		const widthOf = (state: CanvasControllerState, id: string): number =>
			(state.objects[id] as unknown as { width: number }).width;
		/** The state with the text's box as a fallback face left it. */
		const withStaleBox = (
			state: CanvasControllerState,
			id: string,
		): CanvasControllerState => ({
			...state,
			objects: {
				...state.objects,
				[id]: { ...state.objects[id], width: 1 } as ObjectState,
			},
		});
		const openedFile = openFrame(
			createFile(
				docOf([text("outer-text"), frameHolding([text("inner-text")])]),
			),
		);
		const measuredWidth = widthOf(openedFile.outer, "outer-text");
		expect(measuredWidth).toBeGreaterThan(1);

		const remeasuredFile = reduceFile(
			{
				...openedFile,
				outer: withStaleBox(openedFile.outer, "outer-text"),
				opened: {
					...openedFile.opened!,
					state: withStaleBox(openedStateOf(openedFile), "inner-text"),
				},
			},
			{ type: "REMEASURE_TEXT" },
		);
		expect(widthOf(remeasuredFile.outer, "outer-text")).toBe(measuredWidth);
		expect(widthOf(openedStateOf(remeasuredFile), "inner-text")).toBe(
			measuredWidth,
		);
		// No edit: the documents store no size of a text to have changed.
		expect(remeasuredFile.outer.history).toBe(openedFile.outer.history);
	});
});
