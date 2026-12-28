import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	command,
	createDocuments,
	cxOf,
	docOf,
	mainDoc,
	mainTestRegistries,
	CANVAS_ID,
	embeddedDocOf,
	canvasHolding,
	embeddedCanvasContentCache,
	onOpened,
	onMain,
	openedStateOf,
	openEmbeddedCanvas,
	rect,
	reduceDocuments,
	select,
} from "./support/documentsTestKit";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { EmbeddedCanvasState } from "../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { readCachedSnapshotDoc } from "../../history/readCachedSnapshotDoc";
import type {
	CanvasDocumentsAction,
	CanvasDocumentsState,
} from "../CanvasDocumentsTypes";

/** The document a save would write, and what the opened one resolves to. */
const savedDocOf = (documents: CanvasDocumentsState): CanvasDoc =>
	readCachedSnapshotDoc(
		documents.main.history.present,
		mainTestRegistries.objectMapper,
	);

const nudgeInner = (
	documents: CanvasDocumentsState,
	id = "inner-1",
): CanvasDocumentsState =>
	reduceDocuments(
		documents,
		onOpened(select(id)),
		onOpened(command("move-right-large")),
	);

/** What useSyncExternalDoc dispatches for a document the host hands in. */
const syncWith = (doc: CanvasDoc): CanvasDocumentsAction =>
	onMain({
		type: "SYNC_EXTERNAL",
		payload: canvasToState(
			doc,
			mainTestRegistries.objectMapper,
			mainTestRegistries.objectContentResizer,
		),
		doc,
	});

describe("canvasDocumentsReducer: opening", () => {
	it("maps the frame's document onto a state of its own, leaving the file's as it was", () => {
		const documents = createDocuments();
		const openedDocuments = openEmbeddedCanvas(documents);

		expect(Object.keys(openedStateOf(openedDocuments).objects)).toEqual([
			"inner-1",
			"inner-2",
		]);
		expect(openedStateOf(openedDocuments).isOpenedCanvas).toBe(true);
		expect(openedStateOf(openedDocuments).selection.objectIds).toEqual([]);
		expect(openedDocuments.main.objects).toBe(documents.main.objects);
		expect(openedDocuments.main.history).toBe(documents.main.history);
		expect(openedDocuments.main.crossDocumentRequest).toBeNull();
	});

	it("starts from the very objects the frame draws, an edit renewing only its own", () => {
		const opened = openEmbeddedCanvas(createDocuments());
		expect(openedStateOf(opened).objects).toBe(
			embeddedCanvasContentCache.readContent(embeddedDocOf(opened)).objects,
		);

		const edited = reduceDocuments(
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
		const reopenedDocuments = openEmbeddedCanvas(
			reduceDocuments(
				openEmbeddedCanvas(createDocuments()),
				onOpened(command("closeCanvas")),
			),
		);
		expect(reopenedDocuments.opened?.openKey).toBe(2);

		const afterStaleAction = reduceDocuments(
			reopenedDocuments,
			onOpened(select("inner-1"), 1),
		);
		expect(afterStaleAction).toBe(reopenedDocuments);
	});

	it("frames the whole content, never larger than life", () => {
		const { viewport } = openedStateOf(openEmbeddedCanvas(createDocuments()));
		// 140 × 40 of content on an 800 × 600 screen.
		expect(viewport).toEqual({
			zoom: 1,
			minX: 70 - 400,
			minY: 20 - 300,
			width: 800,
			height: 600,
		});

		const wide = docOf([canvasHolding([rect("inner-1", 0, 0, 4000)])]);
		expect(
			openedStateOf(openEmbeddedCanvas(createDocuments(wide))).viewport.zoom,
		).toBeLessThan(1);
	});

	it("starts an empty document at the origin", () => {
		const { viewport } = openedStateOf(
			openEmbeddedCanvas(createDocuments(docOf([canvasHolding([])]))),
		);
		expect(viewport.zoom).toBe(1);
		expect(viewport.minX).toBeLessThan(0);
		expect(viewport.minY).toBeLessThan(0);
	});

	it("puts away what was under way on the main document's screen", () => {
		const documents = createDocuments();
		const openedDocuments = reduceDocuments(
			{
				...documents,
				main: {
					...documents.main,
					selection: { objectIds: [CANVAS_ID], part: null },
					isOtherShapesPopoverOpen: true,
					inertialScrolling: true,
				},
			},
			onMain(command("openCanvas")),
		);
		expect(openedDocuments.opened).not.toBeNull();
		expect(openedDocuments.main.isOtherShapesPopoverOpen).toBe(false);
		expect(openedDocuments.main.inertialScrolling).toBe(false);
	});

	it("opens nothing for an object that is no canvas", () => {
		const documents = reduceDocuments(
			createDocuments(),
			onMain(select("main-rect")),
		);
		expect(reduceDocuments(documents, onMain(command("openCanvas")))).toBe(
			documents,
		);
	});
});

describe("canvasDocumentsReducer: editing the opened canvas", () => {
	it("makes one edit of the file of it, one entry and one save request", () => {
		const openedDocuments = openEmbeddedCanvas(createDocuments());
		const editedDocuments = nudgeInner(openedDocuments);

		const { main } = editedDocuments;
		expect(main.history.past).toHaveLength(1);
		expect(main.saveRequest.version).toBe(
			openedDocuments.main.saveRequest.version + 1,
		);
		expect(openedStateOf(editedDocuments).history).toBe(main.history);
		const embeddedRect = embeddedDocOf(editedDocuments).root[0] as unknown as {
			x: number;
		};
		expect(embeddedRect.x).toBe(10);
		expect(savedDocOf(editedDocuments).root[1]).toMatchObject({
			id: CANVAS_ID,
			doc: { root: [{ id: "inner-1", x: 10 }, { id: "inner-2" }] },
		});
	});

	it("keeps every other object of the file the same reference", () => {
		const openedDocuments = openEmbeddedCanvas(createDocuments());
		const { objects } = nudgeInner(openedDocuments).main;
		expect(objects["main-rect"]).toBe(
			openedDocuments.main.objects["main-rect"],
		);
	});

	it("saves what an edit left alone as the same nodes, in the file and in the canvas", () => {
		// Saved between the edits, so that the two documents are converted in turn.
		const first = nudgeInner(openEmbeddedCanvas(createDocuments()));
		const firstSavedDoc = savedDocOf(first);
		const second = nudgeInner(first);
		const secondSavedDoc = savedDocOf(second);
		const innerNodeOf = (documents: CanvasDocumentsState, id: string) =>
			embeddedDocOf(documents).root.find((node) => node.id === id);

		expect(innerNodeOf(second, "inner-1")).not.toBe(
			innerNodeOf(first, "inner-1"),
		);
		expect(innerNodeOf(second, "inner-2")).toBeDefined();
		expect(innerNodeOf(second, "inner-2")).toBe(innerNodeOf(first, "inner-2"));
		expect(secondSavedDoc.root[0].id).toBe("main-rect");
		expect(secondSavedDoc.root[0]).toBe(firstSavedDoc.root[0]);
	});

	it("keeps a run of nudges one entry", () => {
		const editedDocuments = reduceDocuments(
			nudgeInner(openEmbeddedCanvas(createDocuments())),
			onOpened(command("move-right-large")),
			onOpened(command("move-right-large")),
		);
		expect(editedDocuments.main.history.past).toHaveLength(1);
		expect(cxOf(openedStateOf(editedDocuments), "inner-1")).toBe(20 + 30);
		expect(savedDocOf(editedDocuments).root[1]).toMatchObject({
			doc: { root: [{ x: 30 }, {}] },
		});
	});

	it("leaves the main document alone for a selection and a camera move", () => {
		const openedDocuments = openEmbeddedCanvas(createDocuments());
		const movedDocuments = reduceDocuments(
			openedDocuments,
			onOpened(select("inner-1")),
			onOpened({ type: "SET_CAMERA", camera: { minX: 5, minY: 5, zoom: 2 } }),
		);
		expect(movedDocuments.main).toBe(openedDocuments.main);
	});

	it("shares what was copied, both ways", () => {
		const copiedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onOpened(select("inner-1")),
			onOpened(command("copy")),
		);
		expect(copiedDocuments.main.internalClipboard).not.toBeNull();
		expect(copiedDocuments.main.internalClipboard).toBe(
			openedStateOf(copiedDocuments).internalClipboard,
		);

		const reopenedDocuments = openEmbeddedCanvas(
			reduceDocuments(copiedDocuments, onOpened(command("closeCanvas"))),
		);
		expect(openedStateOf(reopenedDocuments).internalClipboard).toBe(
			copiedDocuments.main.internalClipboard,
		);
	});
});

describe("canvasDocumentsReducer: leaving", () => {
	it("goes back to the file with the frame selected, what was committed kept", () => {
		const leftDocuments = reduceDocuments(
			nudgeInner(openEmbeddedCanvas(createDocuments())),
			onOpened(command("closeCanvas")),
		);
		expect(leftDocuments.opened).toBeNull();
		expect(leftDocuments.main.selection.objectIds).toEqual([CANVAS_ID]);
		expect(embeddedDocOf(leftDocuments).root[0]).toMatchObject({ x: 10 });
	});

	it("commits a text being edited first", () => {
		const editingDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onOpened(select("inner-1")),
			onOpened(command("start-text-edit")),
			onOpened({ type: "UPDATE_TEXT_EDIT", text: "typed" }),
		);
		expect(openedStateOf(editingDocuments).mode.kind).toBe("textEdit");

		const leftDocuments = reduceDocuments(
			editingDocuments,
			onOpened(command("closeCanvas")),
		);
		expect(leftDocuments.opened).toBeNull();
		expect(embeddedDocOf(leftDocuments).root[0]).toMatchObject({
			text: "typed",
		});
		expect(leftDocuments.main.history.past).toHaveLength(1);
	});

	it("takes Escape one step at a time: the selection, then the canvas", () => {
		const selectedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onOpened(select("inner-1")),
		);
		expect(
			reduceDocuments(selectedDocuments, onOpened(command("escapeCanvas"))),
		).toBe(selectedDocuments);

		const clearedDocuments = reduceDocuments(
			selectedDocuments,
			onOpened(command("escapeSelection")),
		);
		expect(clearedDocuments.opened).not.toBeNull();
		expect(
			reduceDocuments(clearedDocuments, onOpened(command("escapeCanvas")))
				.opened,
		).toBeNull();
	});
});

describe("canvasDocumentsReducer: the one history", () => {
	it("undoes and redoes an edit made in the opened canvas, staying in it", () => {
		const editedDocuments = nudgeInner(openEmbeddedCanvas(createDocuments()));
		const undoneDocuments = reduceDocuments(
			editedDocuments,
			onOpened(command("undo")),
		);

		expect(undoneDocuments.opened).not.toBeNull();
		expect(cxOf(openedStateOf(undoneDocuments), "inner-1")).toBe(20);
		expect(openedStateOf(undoneDocuments).selection.objectIds).toEqual([
			"inner-1",
		]);
		expect(openedStateOf(undoneDocuments).history).toBe(
			undoneDocuments.main.history,
		);
		expect(undoneDocuments.main.history.future).toHaveLength(1);
		expect(undoneDocuments.main.saveRequest.version).toBe(
			editedDocuments.main.saveRequest.version + 1,
		);
		expect(savedDocOf(undoneDocuments)).toBe(mainDoc);

		const redoneDocuments = reduceDocuments(
			undoneDocuments,
			onOpened(command("redo")),
		);
		expect(cxOf(openedStateOf(redoneDocuments), "inner-1")).toBe(30);
		expect(embeddedDocOf(redoneDocuments).root[0]).toMatchObject({ x: 10 });
	});

	it("keeps the objects an undo leaves alone the same reference", () => {
		const editedDocuments = nudgeInner(openEmbeddedCanvas(createDocuments()));
		const undoneDocuments = reduceDocuments(
			editedDocuments,
			onOpened(command("undo")),
		);
		expect(openedStateOf(undoneDocuments).objects["inner-2"]).toBe(
			openedStateOf(editedDocuments).objects["inner-2"],
		);
	});

	it("goes back to the file when the step undone was made there", () => {
		const editedDocuments = openEmbeddedCanvas(
			reduceDocuments(
				createDocuments(),
				onMain(select("main-rect")),
				onMain(command("move-right-large")),
			),
		);
		const undoneDocuments = reduceDocuments(
			editedDocuments,
			onOpened(command("undo")),
		);
		expect(undoneDocuments.opened).toBeNull();
		expect(cxOf(undoneDocuments.main, "main-rect")).toBe(20);
	});

	it("goes back to the file when the undo takes the frame away", () => {
		const documents = reduceDocuments(
			createDocuments(docOf([rect("main-rect", 0, 0)])),
			syncWith(mainDoc),
		);
		const undoneDocuments = reduceDocuments(
			openEmbeddedCanvas(documents),
			onOpened(command("undo")),
		);
		expect(undoneDocuments.opened).toBeNull();
		expect(undoneDocuments.main.objects[CANVAS_ID]).toBeUndefined();
	});

	it("undoes from the file what was edited in the canvas since left", () => {
		const leftDocuments = reduceDocuments(
			nudgeInner(openEmbeddedCanvas(createDocuments())),
			onOpened(command("closeCanvas")),
			onMain(command("undo")),
		);
		expect(leftDocuments.opened).toBeNull();
		expect(embeddedDocOf(leftDocuments)).toBe(
			(mainDoc.root[1] as unknown as EmbeddedCanvasState).doc,
		);
	});

	it("reverts to an entry of the file's from inside", () => {
		const twiceEditedDocuments = nudgeInner(
			nudgeInner(openEmbeddedCanvas(createDocuments())),
			"inner-2",
		);
		const revertedDocuments = reduceDocuments(
			twiceEditedDocuments,
			onOpened({
				type: "REVERT_HISTORY",
				entry: twiceEditedDocuments.main.history.past[0].source,
			}),
		);
		expect(cxOf(openedStateOf(revertedDocuments), "inner-1")).toBe(20);
		expect(cxOf(openedStateOf(revertedDocuments), "inner-2")).toBe(120);
		expect(revertedDocuments.main.history.future).toHaveLength(2);
	});

	it("does nothing at the end of the history", () => {
		const openedDocuments = openEmbeddedCanvas(createDocuments());
		expect(reduceDocuments(openedDocuments, onOpened(command("undo")))).toBe(
			openedDocuments,
		);
	});
});

describe("canvasDocumentsReducer: a document from the host", () => {
	const docWithInnerAt = (x: number, mainX = 0): CanvasDoc =>
		docOf([
			rect("main-rect", mainX, 0),
			canvasHolding([rect("inner-1", x, 0), rect("inner-2", 100, 0)]),
		]);

	it("reaches the opened canvas when it changed there", () => {
		const syncedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			syncWith(docWithInnerAt(60)),
		);
		expect(cxOf(openedStateOf(syncedDocuments), "inner-1")).toBe(80);
		expect(openedStateOf(syncedDocuments).history).toBe(
			syncedDocuments.main.history,
		);
		expect(syncedDocuments.main.history.past).toHaveLength(1);
	});

	it("leaves the opened canvas as it is when it changed elsewhere", () => {
		const selectedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onOpened(select("inner-1")),
		);
		const syncedDocuments = reduceDocuments(
			selectedDocuments,
			syncWith(docWithInnerAt(0, 500)),
		);
		const openedState = openedStateOf(syncedDocuments);
		expect(openedState.objects).toBe(openedStateOf(selectedDocuments).objects);
		expect(openedState.selection.objectIds).toEqual(["inner-1"]);
		expect(cxOf(syncedDocuments.main, "main-rect")).toBe(520);

		// The frame's document is a new object of the same content: an edit after it
		// still starts from what the frame holds.
		const editedDocuments = reduceDocuments(
			syncedDocuments,
			onOpened(command("move-right-large")),
			onOpened(command("undo")),
		);
		expect(embeddedDocOf(editedDocuments).root[0]).toMatchObject({ x: 0 });
		expect(cxOf(editedDocuments.main, "main-rect")).toBe(520);
	});

	it("closes the canvas when its frame is gone", () => {
		const syncedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			syncWith(docOf([rect("main-rect", 0, 0)])),
		);
		expect(syncedDocuments.opened).toBeNull();
	});

	it("closes the canvas for another document, the ids it shares aside", () => {
		const loadedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onMain({
				type: "LOAD_DOCUMENT",
				payload: canvasToState(
					mainDoc,
					mainTestRegistries.objectMapper,
					mainTestRegistries.objectContentResizer,
				),
				doc: mainDoc,
			}),
		);
		expect(loadedDocuments.opened).toBeNull();
		expect(loadedDocuments.main.history.past).toEqual([]);
	});

	it("closes the canvas for the answer to an undo that changed it elsewhere", () => {
		const syncedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			{ type: "HOST_HISTORY_REQUESTED" },
			syncWith(docWithInnerAt(0, 500)),
		);
		expect(syncedDocuments.opened).toBeNull();
		expect(syncedDocuments.awaitedHostHistoryCount).toBe(0);
	});

	it("stays for the answer to an undo that changed it there", () => {
		const syncedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			{ type: "HOST_HISTORY_REQUESTED" },
			{ type: "HOST_HISTORY_REQUESTED" },
			syncWith(docWithInnerAt(60)),
		);
		expect(cxOf(openedStateOf(syncedDocuments), "inner-1")).toBe(80);
		expect(syncedDocuments.awaitedHostHistoryCount).toBe(1);
	});

	it("takes no later document for the answer once the person moved on", () => {
		const syncedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			{ type: "HOST_HISTORY_REQUESTED" },
			onOpened(select("inner-1")),
			syncWith(docWithInnerAt(0, 500)),
		);
		expect(syncedDocuments.opened).not.toBeNull();
	});

	it("keeps the canvas open for that answer while a text is being typed", () => {
		const syncedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onOpened(select("inner-1")),
			onOpened(command("start-text-edit")),
			{ type: "HOST_HISTORY_REQUESTED" },
			syncWith(docWithInnerAt(0, 500)),
		);
		expect(openedStateOf(syncedDocuments).mode.kind).toBe("textEdit");
	});
});

describe("canvasDocumentsReducer: both documents", () => {
	it("closes the canvas when the host turns its preview on, the typing committed", () => {
		const previewedDocuments = reduceDocuments(
			openEmbeddedCanvas(createDocuments()),
			onOpened(select("inner-1")),
			onOpened(command("start-text-edit")),
			onOpened({ type: "UPDATE_TEXT_EDIT", text: "typed" }),
			onMain({ type: "SET_HOST_VIEW_ONLY", isViewOnly: true }),
		);
		expect(previewedDocuments.opened).toBeNull();
		expect(previewedDocuments.main.previewOwner).toBe("host");
		expect(embeddedDocOf(previewedDocuments).root[0]).toMatchObject({
			text: "typed",
		});
	});

	it("carries a sidebar opened in the canvas back to the file", () => {
		const openedDocuments = openEmbeddedCanvas(createDocuments());
		const toggledDocuments = reduceDocuments(
			openedDocuments,
			onOpened(command("toggleSidebars")),
		);
		expect(openedStateOf(toggledDocuments).isChromeExpanded).toBe(true);
		expect(toggledDocuments.main.isChromeExpanded).toBe(true);
		expect(toggledDocuments.main.propertyPanel).toBe(
			openedStateOf(toggledDocuments).propertyPanel,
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
		const openedDocuments = openEmbeddedCanvas(
			createDocuments(
				docOf([text("main-text"), canvasHolding([text("inner-text")])]),
			),
		);
		const measuredWidth = widthOf(openedDocuments.main, "main-text");
		expect(measuredWidth).toBeGreaterThan(1);

		const remeasuredDocuments = reduceDocuments(
			{
				...openedDocuments,
				main: withStaleBox(openedDocuments.main, "main-text"),
				opened: {
					...openedDocuments.opened!,
					state: withStaleBox(openedStateOf(openedDocuments), "inner-text"),
				},
			},
			{ type: "REMEASURE_TEXT" },
		);
		expect(widthOf(remeasuredDocuments.main, "main-text")).toBe(measuredWidth);
		expect(widthOf(openedStateOf(remeasuredDocuments), "inner-text")).toBe(
			measuredWidth,
		);
		// No edit: the documents store no size of a text to have changed.
		expect(remeasuredDocuments.main.history).toBe(openedDocuments.main.history);
	});
});
