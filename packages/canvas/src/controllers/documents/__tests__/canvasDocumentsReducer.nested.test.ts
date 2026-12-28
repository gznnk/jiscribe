import type { CanvasDoc, EmbeddedCanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	CANVAS_ID,
	canvasHolding,
	command,
	createDocuments,
	cxOf,
	docOf,
	embeddedCanvasContentCache,
	mainTestRegistries,
	onMain,
	openedStateOf,
	openEmbeddedCanvas,
	rect,
	reduceDocuments,
	reduceOnShown,
	select,
} from "./support/documentsTestKit";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import { readCachedSnapshotDoc } from "../../history/readCachedSnapshotDoc";
import type {
	CanvasDocumentsAction,
	CanvasDocumentsState,
} from "../CanvasDocumentsTypes";
import { readBackgroundBelow } from "../readBackgroundBelow";
import { readDocAtPath } from "../readDocAtPath";

/**
 * A canvas opened inside an opened one: the frame (CANVAS_ID) holds `middle-rect` and
 * a group with `inner-frame` in it, which holds `deep-1` and `deep-2`.
 */

const INNER_CANVAS_ID = "inner-frame";

type Positions = { mainX?: number; middleX?: number; deepX?: number };

const nestedDoc = (
	{ mainX = 0, middleX = 0, deepX = 0 }: Positions = {},
	{ hasInnerCanvas = true }: { hasInnerCanvas?: boolean } = {},
): CanvasDoc =>
	docOf([
		rect("main-rect", mainX, 0),
		canvasHolding([
			rect("middle-rect", middleX, 0),
			{
				id: "middle-group",
				type: "group",
				children: [
					rect("middle-1", 0, 300),
					rect("middle-2", 100, 300),
					...(hasInnerCanvas
						? [
								canvasHolding(
									[rect("deep-1", deepX, 0), rect("deep-2", 100, 0)],
									{
										id: INNER_CANVAS_ID,
									},
								),
							]
						: []),
				],
			},
		]),
	]);

const canvasIdsOf = (documents: CanvasDocumentsState): string[] | null =>
	documents.opened?.path.map(({ canvasId }) => canvasId) ?? null;

const openInner = (documents: CanvasDocumentsState): CanvasDocumentsState =>
	reduceOnShown(documents, select(INNER_CANVAS_ID), command("openCanvas"));

/** The file with the inner canvas on screen. */
const openBoth = (doc: CanvasDoc = nestedDoc()): CanvasDocumentsState =>
	openInner(openEmbeddedCanvas(createDocuments(doc)));

const nudge = (documents: CanvasDocumentsState, id: string) =>
	reduceOnShown(documents, select(id), command("move-right-large"));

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

const HOST_HISTORY: CanvasDocumentsAction = { type: "HOST_HISTORY_REQUESTED" };

const savedDocOf = (documents: CanvasDocumentsState): CanvasDoc =>
	readCachedSnapshotDoc(
		documents.main.history.present,
		mainTestRegistries.objectMapper,
	);

const embeddedDocIn = (doc: CanvasDoc, id: string): CanvasDoc => {
	const find = (objects: readonly ObjectDoc[]): ObjectDoc | undefined =>
		objects
			.flatMap((object) => [
				object,
				...((object as { children?: ObjectDoc[] }).children ?? []),
			])
			.find((object) => object.id === id);
	return (find(doc.root) as EmbeddedCanvasDoc).doc;
};

describe("canvasDocumentsReducer: a canvas inside an opened one", () => {
	it("opens over the main document, the way in kept", () => {
		const outerDocuments = openEmbeddedCanvas(createDocuments(nestedDoc()));
		const documents = openInner(outerDocuments);

		expect(canvasIdsOf(documents)).toEqual([CANVAS_ID, INNER_CANVAS_ID]);
		expect(Object.keys(openedStateOf(documents).objects)).toEqual([
			"deep-1",
			"deep-2",
		]);
		expect(documents.opened?.openKey).toBe(2);
		expect(documents.main).toBe(outerDocuments.main);
	});

	it("makes one edit of the file of an edit in it", () => {
		const opened = openBoth();
		const edited = nudge(opened, "deep-1");

		expect(edited.main.history.past).toHaveLength(1);
		expect(edited.main.saveRequest.version).toBe(
			opened.main.saveRequest.version + 1,
		);
		expect(savedDocOf(edited)).toEqual(nestedDoc({ deepX: 10 }));
	});

	it("keeps a run of nudges one entry", () => {
		const edited = reduceOnShown(
			nudge(openBoth(), "deep-1"),
			command("move-right-large"),
			command("move-right-large"),
		);
		expect(edited.main.history.past).toHaveLength(1);
		expect(savedDocOf(edited)).toEqual(nestedDoc({ deepX: 30 }));
	});

	it("leaves what the edit did not touch the same objects at every level", () => {
		const opened = openBoth();
		const edited = nudge(opened, "deep-1");
		const readState = (documents: CanvasDocumentsState, ids: string[]) => {
			const doc = readDocAtPath(
				documents.main.objects,
				ids,
				embeddedCanvasContentCache.readState,
			);
			return embeddedCanvasContentCache.readState(doc!).objects;
		};

		const middleIds = [CANVAS_ID];
		for (const id of ["middle-rect", "middle-group", "middle-1"]) {
			expect(readState(edited, middleIds)[id]).toBe(
				readState(opened, middleIds)[id],
			);
		}
		const innerIds = [CANVAS_ID, INNER_CANVAS_ID];
		expect(readState(edited, innerIds)["deep-2"]).toBe(
			readState(opened, innerIds)["deep-2"],
		);
		expect(readState(edited, innerIds)).toBe(openedStateOf(edited).objects);
	});

	it("takes in a pasted canvas object", () => {
		const copied = reduceDocuments(
			createDocuments(nestedDoc()),
			onMain(select(CANVAS_ID)),
			onMain(command("copy")),
		);
		const opened = openEmbeddedCanvas(copied);
		const pasted = reduceOnShown(opened, {
			type: "PASTE",
			data: copied.main.internalClipboard!,
		});
		expect(
			Object.values(openedStateOf(pasted).objects).filter(
				({ type }) => type === "canvas",
			),
		).toHaveLength(2);
	});
});

describe("canvasDocumentsReducer: leaving a canvas inside an opened one", () => {
	it("goes back one canvas at a time, to where each was looked at from", () => {
		const outerDocuments = reduceOnShown(
			openEmbeddedCanvas(createDocuments(nestedDoc())),
			{ type: "SET_CAMERA", camera: { minX: 5, minY: 7, zoom: 2 } },
		);
		const outerViewport = openedStateOf(outerDocuments).viewport;
		const edited = nudge(openInner(outerDocuments), "deep-1");

		const inOuter = reduceOnShown(edited, command("closeCanvas"));
		expect(canvasIdsOf(inOuter)).toEqual([CANVAS_ID]);
		expect(openedStateOf(inOuter).viewport).toEqual(outerViewport);
		expect(openedStateOf(inOuter).selection.objectIds).toEqual([
			INNER_CANVAS_ID,
		]);
		expect(inOuter.opened?.openKey).toBe(3);
		expect(inOuter.main).toBe(edited.main);

		const inMain = reduceOnShown(inOuter, command("closeCanvas"));
		expect(inMain.opened).toBeNull();
		expect(inMain.main.selection.objectIds).toEqual([CANVAS_ID]);
		expect(savedDocOf(inMain)).toEqual(nestedDoc({ deepX: 10 }));
	});

	it("keeps the size the screen has by now", () => {
		const opened = openBoth();
		const resized: CanvasDocumentsState = {
			...opened,
			opened: {
				...opened.opened!,
				state: {
					...openedStateOf(opened),
					viewport: { ...openedStateOf(opened).viewport, width: 500 },
				},
			},
		};
		expect(
			openedStateOf(reduceOnShown(resized, command("closeCanvas"))).viewport
				.width,
		).toBe(500);
	});

	it("commits a text being typed on the way", () => {
		const left = reduceOnShown(
			openBoth(),
			select("deep-1"),
			command("start-text-edit"),
			{ type: "UPDATE_TEXT_EDIT", text: "typed" },
			command("closeCanvas"),
		);
		expect(canvasIdsOf(left)).toEqual([CANVAS_ID]);
		expect(
			embeddedDocIn(embeddedDocIn(savedDocOf(left), CANVAS_ID), INNER_CANVAS_ID)
				.root[0],
		).toMatchObject({ text: "typed" });
	});

	it("goes on editing the outer canvas on top of what was edited inside", () => {
		const edited = nudge(
			reduceOnShown(nudge(openBoth(), "deep-1"), command("closeCanvas")),
			"middle-rect",
		);
		expect(savedDocOf(edited)).toEqual(nestedDoc({ middleX: 10, deepX: 10 }));
	});
});

describe("canvasDocumentsReducer: the one history from two canvases in", () => {
	it("goes out to the document each step was made in", () => {
		// One edit in each of the three documents, from the main one inwards.
		const editedMain = reduceDocuments(
			createDocuments(nestedDoc()),
			onMain(select("main-rect")),
			onMain(command("move-right-large")),
		);
		const editedAll = nudge(
			openInner(nudge(openEmbeddedCanvas(editedMain), "middle-rect")),
			"deep-1",
		);
		expect(editedAll.main.history.past).toHaveLength(3);

		const undoneInner = reduceOnShown(editedAll, command("undo"));
		expect(canvasIdsOf(undoneInner)).toEqual([CANVAS_ID, INNER_CANVAS_ID]);
		expect(cxOf(openedStateOf(undoneInner), "deep-1")).toBe(20);

		const undoneOuter = reduceOnShown(undoneInner, command("undo"));
		expect(canvasIdsOf(undoneOuter)).toEqual([CANVAS_ID]);
		expect(cxOf(openedStateOf(undoneOuter), "middle-rect")).toBe(20);
		expect(openedStateOf(undoneOuter).selection.objectIds).toEqual([
			INNER_CANVAS_ID,
		]);

		const undoneMain = reduceOnShown(undoneOuter, command("undo"));
		expect(undoneMain.opened).toBeNull();
		expect(savedDocOf(undoneMain)).toEqual(nestedDoc());
	});

	it("goes all the way out for a step made in the main document alone", () => {
		const editedMain = reduceDocuments(
			createDocuments(nestedDoc()),
			onMain(select("main-rect")),
			onMain(command("move-right-large")),
		);
		const undone = reduceOnShown(
			openInner(openEmbeddedCanvas(editedMain)),
			command("undo"),
		);
		expect(undone.opened).toBeNull();
		expect(cxOf(undone.main, "main-rect")).toBe(20);
	});

	it("brings what changed in the outer canvas into view", () => {
		const farAway = nudge(
			reduceOnShown(openEmbeddedCanvas(createDocuments(nestedDoc())), {
				type: "SET_CAMERA",
				camera: { minX: 0, minY: 0, zoom: 1 },
			}),
			"middle-rect",
		);
		const undone = reduceOnShown(
			openInner(
				reduceOnShown(farAway, {
					type: "SET_CAMERA",
					camera: { minX: 90, minY: 30, zoom: 1 },
				}),
			),
			command("undo"),
		);
		expect(canvasIdsOf(undone)).toEqual([CANVAS_ID]);
		expect(openedStateOf(undone).viewport.minX).toBeLessThan(10);
	});

	it("goes out to the canvas the inner one was made in when an undo takes it away", () => {
		const documents = reduceDocuments(
			createDocuments(nestedDoc({}, { hasInnerCanvas: false })),
			syncWith(nestedDoc()),
		);
		const undone = reduceOnShown(
			openInner(openEmbeddedCanvas(documents)),
			command("undo"),
		);
		expect(canvasIdsOf(undone)).toEqual([CANVAS_ID]);
		expect(openedStateOf(undone).objects[INNER_CANVAS_ID]).toBeUndefined();
		expect(openedStateOf(undone).selection.objectIds).toEqual([]);
	});
});

describe("canvasDocumentsReducer: a document from the host two canvases in", () => {
	it("reaches the inner canvas when it changed there", () => {
		const synced = reduceDocuments(
			openBoth(),
			syncWith(nestedDoc({ deepX: 60 })),
		);
		expect(canvasIdsOf(synced)).toEqual([CANVAS_ID, INNER_CANVAS_ID]);
		expect(cxOf(openedStateOf(synced), "deep-1")).toBe(80);
	});

	it("gives its frame the very objects its screen has taken over", () => {
		const synced = reduceDocuments(
			openBoth(),
			syncWith(nestedDoc({ deepX: 60 })),
		);
		const doc = readDocAtPath(
			synced.main.objects,
			[CANVAS_ID, INNER_CANVAS_ID],
			embeddedCanvasContentCache.readState,
		);
		expect(embeddedCanvasContentCache.readState(doc!).objects).toBe(
			openedStateOf(synced).objects,
		);
	});

	it("leaves it as it is when it changed around it, and is there on the way back", () => {
		const selected = reduceOnShown(openBoth(), select("deep-1"));
		const synced = reduceDocuments(
			selected,
			syncWith(nestedDoc({ middleX: 60 })),
		);
		expect(openedStateOf(synced).objects).toBe(openedStateOf(selected).objects);
		expect(openedStateOf(synced).selection.objectIds).toEqual(["deep-1"]);

		const inOuter = reduceOnShown(synced, command("closeCanvas"));
		expect(cxOf(openedStateOf(inOuter), "middle-rect")).toBe(80);
	});

	it("goes out to the outer canvas when the inner one is gone, nothing selected", () => {
		const outerDocuments = openEmbeddedCanvas(createDocuments(nestedDoc()));
		const synced = reduceDocuments(
			openInner(outerDocuments),
			syncWith(nestedDoc({}, { hasInnerCanvas: false })),
		);
		expect(canvasIdsOf(synced)).toEqual([CANVAS_ID]);
		expect(openedStateOf(synced).selection.objectIds).toEqual([]);
		expect(openedStateOf(synced).viewport).toEqual(
			openedStateOf(outerDocuments).viewport,
		);
	});

	it("goes all the way out when the outer one is gone", () => {
		const synced = reduceDocuments(
			openBoth(),
			syncWith(docOf([rect("main-rect", 0, 0)])),
		);
		expect(synced.opened).toBeNull();
	});

	it("goes out for the answer to an undo that changed the outer canvas, still waiting for the next", () => {
		const synced = reduceDocuments(
			openBoth(),
			HOST_HISTORY,
			HOST_HISTORY,
			syncWith(nestedDoc({ middleX: 60 })),
		);
		expect(canvasIdsOf(synced)).toEqual([CANVAS_ID]);
		expect(cxOf(openedStateOf(synced), "middle-rect")).toBe(80);
		expect(synced.awaitedHostHistoryCount).toBe(1);

		const syncedAgain = reduceDocuments(
			synced,
			syncWith(nestedDoc({ mainX: 60, middleX: 60 })),
		);
		expect(syncedAgain.opened).toBeNull();
	});

	it("waits for no answer once the person went back", () => {
		const left = reduceOnShown(
			reduceDocuments(openBoth(), HOST_HISTORY),
			command("closeCanvas"),
		);
		expect(canvasIdsOf(left)).toEqual([CANVAS_ID]);
		expect(left.awaitedHostHistoryCount).toBe(0);
	});

	it("closes every canvas for the host's preview and for another document", () => {
		expect(
			reduceDocuments(
				openBoth(),
				onMain({ type: "SET_HOST_VIEW_ONLY", isViewOnly: true }),
			).opened,
		).toBeNull();
		const doc = nestedDoc();
		expect(
			reduceDocuments(
				openBoth(),
				onMain({
					type: "LOAD_DOCUMENT",
					payload: canvasToState(
						doc,
						mainTestRegistries.objectMapper,
						mainTestRegistries.objectContentResizer,
					),
					doc,
				}),
			).opened,
		).toBeNull();
	});
});

describe("readBackgroundBelow", () => {
	const backgroundBelow = (
		mainBackground: string | undefined,
		middleBackground: string | undefined,
		canvasIds: string[],
	) => {
		const doc = {
			...docOf([
				canvasHolding([], {
					doc: {
						version: 1,
						background: middleBackground,
						root: [canvasHolding([], { id: INNER_CANVAS_ID })],
					},
				}),
			]),
			background: mainBackground,
		};
		return readBackgroundBelow(
			createDocuments(doc).main,
			canvasIds,
			embeddedCanvasContentCache.readState,
		);
	};

	it("is that of the nearest document around the opened one", () => {
		const both = [CANVAS_ID, INNER_CANVAS_ID];
		expect(backgroundBelow("#111111", "#222222", both)).toBe("#222222");
		expect(backgroundBelow("#111111", undefined, both)).toBe("#111111");
		expect(backgroundBelow(undefined, undefined, both)).toBeUndefined();
		expect(backgroundBelow("#111111", "#222222", [CANVAS_ID])).toBe("#111111");
	});
});
