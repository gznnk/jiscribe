import { describe, expect, it, vi } from "vitest";

import { createTestState } from "./support/createTestState";
import { twoRectsDoc } from "./support/fixtures";
import type {
	ObjectPartClipboardContent,
	ObjectPartPasteContent,
	ObjectPartPick,
} from "../../../rendering/objects/registry/ObjectPartClipboardTypes";
import type { ObjectPartKindDefinition } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { readCopiedObjects } from "../../__tests__/support/readCopiedObjects";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { InternalClipboard } from "../../commands/selection/InternalClipboard";
import {
	type ClipboardParts,
	serializeClipboardParts,
} from "../../commands/selection/PartClipboardFormat";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type {
	ObjectPartRange,
	ObjectPartSelection,
} from "../../selection/CanvasSelection";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/** A rect carrying a row of cells the test kind addresses, in a field nothing else reads. */
type CellRect = ObjectState & { cells: Record<string, string> };

const CELL_KIND = "cell";

/** The part kind under test: one part per key of `cells`, in key order. */
const createCellKind = (
	overrides: Partial<ObjectPartKindDefinition<CellRect>>,
): ObjectPartKindDefinition<CellRect> => ({
	kind: CELL_KIND,
	has: (rect, cellId) => Object.hasOwn(rect.cells, cellId),
	list: (rect) => Object.keys(rect.cells),
	...overrides,
});

/** The cells' values joined by tabs, the way a grid writes a row. */
const copyCells = (
	rect: CellRect,
	pick: ObjectPartPick,
): ObjectPartClipboardContent => ({
	text: pick.partIds.map((cellId) => rect.cells[cellId]).join("\t"),
	data: { copied: pick.partIds.map((cellId) => rect.cells[cellId]) },
});

/** Empties the cells, keeping every one of them. */
const emptyCells = (rect: CellRect, cellIds: readonly string[]) => ({
	object: {
		...rect,
		cells: {
			...rect.cells,
			...Object.fromEntries(cellIds.map((cellId) => [cellId, ""])),
		},
	},
});

/**
 * Takes the cells away and renumbers the rest from the first id, so `list`
 * names fewer parts after it while the picked ids may still name a part.
 */
const removeCells = (rect: CellRect, cellIds: readonly string[]) => {
	const cellKeys = Object.keys(rect.cells);
	const keptValues = cellKeys
		.filter((cellId) => !cellIds.includes(cellId))
		.map((cellId) => rect.cells[cellId]);
	return {
		object: {
			...rect,
			cells: Object.fromEntries(
				keptValues.map((value, index) => [cellKeys[index], value]),
			),
		},
	};
};

/** Writes the pasted text into every picked cell. */
const writeTextIntoCells = (
	rect: CellRect,
	pick: ObjectPartPick,
	content: ObjectPartPasteContent,
) => ({
	object: {
		...rect,
		cells: {
			...rect.cells,
			...Object.fromEntries(
				pick.partIds.map((cellId) => [cellId, content.text]),
			),
		},
	},
});

const createReducer = (kind: ObjectPartKindDefinition<CellRect>) => {
	const registries = createTestRegistries();
	registries.objectPartKind.register("rect", [kind]);
	return createCanvasReducer(registries);
};

const range = (anchorId: string, focusId = anchorId): ObjectPartRange => ({
	anchorId,
	focusId,
});

const cellPick = (...ranges: ObjectPartRange[]): ObjectPartSelection => ({
	kind: CELL_KIND,
	ranges,
});

const baseObjects = createTestState(twoRectsDoc).objects;

/** rect-1 holding cells a, b and c, with `part` picked inside it. */
const createState = (
	part: ObjectPartSelection | null,
	overrides?: Partial<CanvasControllerState>,
): CanvasControllerState =>
	createTestState(twoRectsDoc, {
		objects: {
			...baseObjects,
			"rect-1": {
				...baseObjects["rect-1"],
				cells: { a: "1", b: "2", c: "3" },
			} as CellRect,
		},
		selection: selectionOf(["rect-1"], part),
		contextMenuPosition: { clientX: 10, clientY: 10 },
		...overrides,
	});

const cellsOf = (state: CanvasControllerState): Record<string, string> =>
	(state.objects["rect-1"] as CellRect).cells;

const copyCommand: CanvasAction = { type: "COMMAND", commandId: "copy" };
const cutCommand: CanvasAction = { type: "COMMAND", commandId: "cut" };

const pasteText = (
	text: string | null,
	html: string | null = null,
): CanvasAction => ({
	type: "PASTE_CLIPBOARD",
	text,
	objects: null,
	partsJson: null,
	html,
});

/** A paste of text the OS clipboard carries parts beside, as their payload's JSON. */
const pasteParts = (
	text: string,
	parts: ClipboardParts,
	html: string | null = null,
): CanvasAction => ({
	type: "PASTE_CLIPBOARD",
	text,
	objects: null,
	partsJson: serializeClipboardParts(parts),
	html,
});

/** What a copy from rect-1's cells a and b left on the internal clipboard. */
const copiedCells = (
	objectType = "rect",
): Extract<InternalClipboard, { kind: "parts" }> => ({
	kind: "parts",
	objectType,
	partKind: CELL_KIND,
	content: { text: "1\t2", data: { copied: ["1", "2"] } },
	copyId: "copy-1",
});

/** What a copy from rect-1's cells a and b leaves, under whatever copy id it drew. */
const freshlyCopiedCells = () => ({
	...copiedCells(),
	copyId: expect.any(String),
});

describe("canvasReducer / clipboard over picked parts", () => {
	describe("copy", () => {
		it("puts what the kind's copy gives on the internal clipboard, handing it the expanded pick", () => {
			const copy = vi.fn(copyCells);
			const reducer = createReducer(createCellKind({ copy }));
			const state = createState(cellPick(range("a", "b")));

			const next = reducer(state, copyCommand);

			expect(copy).toHaveBeenCalledWith(state.objects["rect-1"], {
				ranges: [range("a", "b")],
				partIds: ["a", "b"],
			});
			expect(next.internalClipboard).toEqual(freshlyCopiedCells());
			expect(next.commitVersion).toBe(state.commitVersion);
		});

		it("leaves the clipboard as it was when the kind's copy refuses", () => {
			const reducer = createReducer(createCellKind({ copy: () => null }));
			const held = copiedCells("ellipse");
			const state = createState(cellPick(range("a")), {
				internalClipboard: held,
			});

			expect(reducer(state, copyCommand).internalClipboard).toBe(held);
		});

		it("copies the object as a whole for a kind declaring no copy", () => {
			const reducer = createReducer(createCellKind({}));
			const next = reducer(createState(cellPick(range("a"))), copyCommand);

			expect(readCopiedObjects(next).rootIds).toEqual(["rect-1"]);
		});
	});

	describe("cut", () => {
		it("copies, empties the cells and keeps the pick, in one undo step, when the kind's list is unchanged", () => {
			const reducer = createReducer(
				createCellKind({ copy: copyCells, delete: emptyCells }),
			);
			const pick = cellPick(range("a", "b"));
			const state = createState(pick);

			const next = reducer(state, cutCommand);

			expect(next.internalClipboard).toEqual(freshlyCopiedCells());
			expect(cellsOf(next)).toEqual({ a: "", b: "", c: "3" });
			expect(next.selection.objectIds).toEqual(["rect-1"]);
			expect(next.selection.part).toBe(pick);
			expect(next.commitVersion).toBe(state.commitVersion + 1);
			expect(next.history.past).toHaveLength(state.history.past.length + 1);
		});

		it("drops the pick, keeping the object selected, when the deletion changes what the kind's list names", () => {
			const reducer = createReducer(
				createCellKind({ copy: copyCells, delete: removeCells }),
			);

			const next = reducer(createState(cellPick(range("a"))), cutCommand);

			expect(cellsOf(next)).toEqual({ a: "2", b: "3" });
			expect(next.selection.objectIds).toEqual(["rect-1"]);
			expect(next.selection.part).toBeNull();
		});

		it("does nothing when the kind's copy refuses, rather than cutting the object", () => {
			const deleteCells = vi.fn(emptyCells);
			const reducer = createReducer(
				createCellKind({ copy: () => null, delete: deleteCells }),
			);
			const state = createState(cellPick(range("a")));

			const next = reducer(state, cutCommand);

			expect(deleteCells).not.toHaveBeenCalled();
			expect(next.objects).toBe(state.objects);
			expect(next.internalClipboard).toBeNull();
			expect(next.commitVersion).toBe(state.commitVersion);
		});

		it("keeps the copy alone when the kind's delete refuses", () => {
			const reducer = createReducer(
				createCellKind({ copy: copyCells, delete: () => null }),
			);
			const state = createState(cellPick(range("a", "b")));

			const next = reducer(state, cutCommand);

			expect(next.internalClipboard).toEqual(freshlyCopiedCells());
			expect(next.objects).toBe(state.objects);
			expect(next.commitVersion).toBe(state.commitVersion);
		});

		it("copies alone for a kind declaring no delete", () => {
			const reducer = createReducer(createCellKind({ copy: copyCells }));
			const state = createState(cellPick(range("a", "b")));

			const next = reducer(state, cutCommand);

			expect(next.internalClipboard).toEqual(freshlyCopiedCells());
			expect(next.objects["rect-1"]).toBe(state.objects["rect-1"]);
		});
	});

	describe("paste", () => {
		const pasteKind = (
			paste: NonNullable<ObjectPartKindDefinition<CellRect>["paste"]>,
		) => createReducer(createCellKind({ paste }));

		it("leaves the view alone when it writes into an object a paste left selected", () => {
			const reducer = pasteKind(writeTextIntoCells);
			// rect-1 is the last paste, still selected, and off screen: a further
			// object paste would pan to it, a write into its parts must not.
			const state = createState(cellPick(range("c")), {
				lastDuplicate: {
					newIds: ["rect-1"],
					cx: 0,
					cy: 0,
					offset: { x: 20, y: 20 },
				},
				viewport: { minX: 5000, minY: 5000, width: 1000, height: 800, zoom: 1 },
			});

			const after = reducer(state, pasteText("9"));

			expect(cellsOf(after).c).toBe("9");
			expect(after.viewport).toBe(state.viewport);
		});

		it("pastes the canvas objects the OS clipboard holds, whatever is picked", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const copied = reducer(createState(null), copyCommand);
			const state = createState(cellPick(range("a")), {
				internalClipboard: copiedCells(),
			});

			const next = reducer(state, {
				type: "PASTE_CLIPBOARD",
				text: "ignored",
				objects: readCopiedObjects(copied),
				partsJson: null,
				html: null,
			});

			expect(paste).not.toHaveBeenCalled();
			expect(next.rootIds).toHaveLength(state.rootIds.length + 1);
			expect(next.contextMenuPosition).toBeNull();
		});

		it.each([
			["the text the copy wrote", "1\t2"],
			["no text, the OS clipboard being unreadable", null],
		])("hands back the copy's data for %s", (_label, text) => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copiedCells(),
			});

			reducer(state, pasteText(text));

			expect(paste).toHaveBeenCalledWith(
				state.objects["rect-1"],
				{ ranges: [range("c")], partIds: ["c"] },
				{
					text: "1\t2",
					data: { copied: ["1", "2"] },
					sourcePartKind: CELL_KIND,
				},
			);
		});

		it("hands the OS clipboard's parts of the same type over the internal clipboard's copy", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copiedCells(),
			});

			reducer(
				state,
				pasteParts("x\r\ny", {
					objectType: "rect",
					partKind: "row",
					text: "x\ny",
					data: null,
				}),
			);

			expect(paste.mock.calls[0][2]).toEqual({
				text: "x\ny",
				data: null,
				sourcePartKind: "row",
			});
		});

		it("decides by the internal clipboard when the OS clipboard's parts are of another type", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copiedCells(),
			});

			reducer(
				state,
				pasteParts("1\t2", {
					objectType: "ellipse",
					partKind: CELL_KIND,
					text: "1\t2",
					data: { copied: ["other"] },
				}),
			);

			expect(paste.mock.calls[0][2]).toEqual({
				text: "1\t2",
				data: { copied: ["1", "2"] },
				sourcePartKind: CELL_KIND,
			});
		});

		it("hands the text alone for parts of another type with no copy of its own to fall back to", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")));

			reducer(
				state,
				pasteParts("1\t2", {
					objectType: "ellipse",
					partKind: CELL_KIND,
					text: "1\t2",
					data: { copied: ["other"] },
				}),
			);

			expect(paste.mock.calls[0][2]).toEqual({ text: "1\t2" });
		});

		it("drops OS clipboard parts whose text is not the text/plain beside them", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")));

			reducer(
				state,
				pasteParts("rewritten", {
					objectType: "rect",
					partKind: CELL_KIND,
					text: "1\t2",
					data: { copied: ["1", "2"] },
				}),
			);

			expect(paste.mock.calls[0][2]).toEqual({ text: "rewritten" });
		});

		it.each([
			["no part picked", null, { paste: writeTextIntoCells }],
			["a picked kind declaring no paste", cellPick(range("c")), {}],
		])(
			"leaves the OS clipboard's parts unparsed with %s",
			(_label, part, overrides) => {
				const reducer = createReducer(createCellKind(overrides));
				const partsJson = serializeClipboardParts({
					objectType: "rect",
					partKind: CELL_KIND,
					text: "1\t2",
					data: null,
				});
				const parseJson = vi.spyOn(JSON, "parse");

				reducer(createState(part), {
					type: "PASTE_CLIPBOARD",
					text: "1\t2",
					objects: null,
					partsJson,
					html: null,
				});

				expect(parseJson).not.toHaveBeenCalledWith(partsJson);
				parseJson.mockRestore();
			},
		);

		it("matches the copied text across line-ending conversions", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: {
					...copiedCells(),
					content: { text: "1\n2", data: "rows" },
				},
			});

			reducer(state, pasteText("1\r\n2"));

			expect(paste.mock.calls[0][2]).toEqual({
				text: "1\n2",
				data: "rows",
				sourcePartKind: CELL_KIND,
			});
		});

		it("hands no sourcePartKind with a copy that gave no data", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: { ...copiedCells(), content: { text: "1\t2" } },
			});

			reducer(state, pasteText(null));

			expect(paste.mock.calls[0][2]).toEqual({ text: "1\t2" });
		});

		it("hands the text alone when the OS clipboard holds other text than the copy wrote", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copiedCells(),
			});

			const next = reducer(state, pasteText("from elsewhere"));

			expect(paste.mock.calls[0][2]).toEqual({ text: "from elsewhere" });
			expect(cellsOf(next).c).toBe("from elsewhere");
		});

		it("hands the text alone when the copy came from another type", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copiedCells("ellipse"),
			});

			reducer(state, pasteText("1\t2"));

			expect(paste.mock.calls[0][2]).toEqual({ text: "1\t2" });
		});

		describe("html", () => {
			const HTML = "<table><tr><td>1</td><td>2</td></tr></table>";

			it("hands no html with the OS clipboard's parts of the same type", () => {
				const paste = vi.fn(writeTextIntoCells);
				const reducer = pasteKind(paste);
				const state = createState(cellPick(range("c")));

				reducer(
					state,
					pasteParts(
						"1\t2",
						{
							objectType: "rect",
							partKind: CELL_KIND,
							text: "1\t2",
							data: null,
						},
						HTML,
					),
				);

				expect(paste.mock.calls[0][2]).toEqual({
					text: "1\t2",
					data: null,
					sourcePartKind: CELL_KIND,
				});
			});

			it("hands no html with the internal clipboard's copy that gave data", () => {
				const paste = vi.fn(writeTextIntoCells);
				const reducer = pasteKind(paste);
				const state = createState(cellPick(range("c")), {
					internalClipboard: {
						...copiedCells(),
						content: { ...copiedCells().content, html: "<b>copy</b>" },
					},
				});

				reducer(state, pasteText("1\t2", HTML));

				expect(paste.mock.calls[0][2]).toEqual({
					text: "1\t2",
					data: { copied: ["1", "2"] },
					sourcePartKind: CELL_KIND,
				});
			});

			it("hands the internal clipboard's copy's html when the copy gave no data", () => {
				const paste = vi.fn(writeTextIntoCells);
				const reducer = pasteKind(paste);
				const state = createState(cellPick(range("c")), {
					internalClipboard: {
						...copiedCells(),
						content: { text: "1\t2", html: "<b>copy</b>" },
					},
				});

				reducer(state, pasteText("1\t2", null));

				expect(paste.mock.calls[0][2]).toEqual({
					text: "1\t2",
					html: "<b>copy</b>",
				});
			});

			it("hands the clipboard's text/html beside text from elsewhere", () => {
				const paste = vi.fn(writeTextIntoCells);
				const reducer = pasteKind(paste);
				const state = createState(cellPick(range("c")), {
					internalClipboard: copiedCells("ellipse"),
				});

				reducer(state, pasteText("1\t2", HTML));

				expect(paste.mock.calls[0][2]).toEqual({ text: "1\t2", html: HTML });
			});

			it("is not asked about html beside empty text from elsewhere", () => {
				const paste = vi.fn(writeTextIntoCells);
				const reducer = pasteKind(paste);
				const state = createState(cellPick(range("c")));

				reducer(state, pasteText("", HTML));

				expect(paste).not.toHaveBeenCalled();
			});
		});

		it("is not asked about empty text from elsewhere, and pastes nothing", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copiedCells("ellipse"),
			});

			const next = reducer(state, pasteText(""));

			expect(paste).not.toHaveBeenCalled();
			expect(next.objects).toBe(state.objects);
			expect(next.contextMenuPosition).toBeNull();
		});

		it("falls back to the internal clipboard's objects when it has no content to hand the kind", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const copied = reducer(createState(null), copyCommand);
			const state = createState(cellPick(range("c")), {
				internalClipboard: copied.internalClipboard,
			});

			const next = reducer(state, pasteText(null));

			expect(paste).not.toHaveBeenCalled();
			expect(next.rootIds).toHaveLength(state.rootIds.length + 1);
		});

		it("pastes nothing from copied parts with no part picked", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(null, { internalClipboard: copiedCells() });

			const next = reducer(state, pasteText("1\t2"));

			expect(paste).not.toHaveBeenCalled();
			expect(next.objects).toBe(state.objects);
			expect(next.contextMenuPosition).toBeNull();
		});

		it("changes nothing but the menu when the kind's paste refuses", () => {
			const reducer = pasteKind(() => null);
			const state = createState(cellPick(range("c")));

			const next = reducer(state, pasteText("x"));

			expect(next.objects).toBe(state.objects);
			expect(next.commitVersion).toBe(state.commitVersion);
			expect(next.contextMenuPosition).toBeNull();
		});

		it("writes the object in one undo step, keeping the pick when the kind names none", () => {
			const reducer = pasteKind(writeTextIntoCells);
			const pick = cellPick(range("b", "c"));
			const state = createState(pick);

			const next = reducer(state, pasteText("x"));

			expect(cellsOf(next)).toEqual({ a: "1", b: "x", c: "x" });
			expect(next.selection.part).toBe(pick);
			expect(next.commitVersion).toBe(state.commitVersion + 1);
			expect(next.history.past).toHaveLength(state.history.past.length + 1);
			expect(next.contextMenuPosition).toBeNull();
		});

		it("picks the ranges the kind gives back", () => {
			const reducer = pasteKind((rect, pick, content) => ({
				...writeTextIntoCells(rect, pick, content),
				pickedRanges: [range("a", "c")],
			}));

			const next = reducer(createState(cellPick(range("a"))), pasteText("x"));

			expect(next.selection.part).toEqual(cellPick(range("a", "c")));
		});

		it("drops the pick, keeping the object selected, for an empty list of ranges", () => {
			const reducer = pasteKind((rect, pick, content) => ({
				...writeTextIntoCells(rect, pick, content),
				pickedRanges: [],
			}));

			const next = reducer(createState(cellPick(range("a"))), pasteText("x"));

			expect(next.selection.objectIds).toEqual(["rect-1"]);
			expect(next.selection.part).toBeNull();
		});

		it("is refused mid-drag", () => {
			const paste = vi.fn(writeTextIntoCells);
			const reducer = pasteKind(paste);
			const state = createState(cellPick(range("a")), {
				drag: { kind: "move" } as unknown as CanvasControllerState["drag"],
			});

			expect(reducer(state, pasteText("x"))).toBe(state);
			expect(paste).not.toHaveBeenCalled();
		});
	});
});
