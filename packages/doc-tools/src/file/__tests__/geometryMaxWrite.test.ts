// The write-back's bound on coordinates and sizes (checkCanvasWrite): an edit is
// refused for taking a shape past GEOMETRY_MAGNITUDE_MAX, judged by shape, and the
// fixes diagnoseDoc advises for a shape already past it go through it step by step.

import { readFile } from "node:fs/promises";

import { isAiDocOp } from "@jiscribe/ai-tools";
import { applyCanvasOp, createCanvasOpHistory } from "@jiscribe/ai-tools/apply";
import type { CanvasDoc } from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { standardCanvasToolSet, standardDocOps } from "../../canvasTools";
import { diagnoseDoc } from "../../diagnoseDoc";
import {
	checkCanvasWrite,
	IntroducedDiagnosticsError,
	loadCanvasFile,
	saveCanvasFile,
	serializeCanvasFile,
} from "../canvasStore";
import type {
	CanvasFileContent,
	TempCanvasWorkspace,
} from "./tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "./tempCanvasWorkspace";

const validatorName = "check_this";

let workspace: TempCanvasWorkspace;

beforeEach(async () => {
	workspace = await createTempCanvasWorkspace();
});

afterEach(async () => {
	await workspace.remove();
});

/** Runs one canvas tool on a copy of `doc`, failing the test when the tool does. */
const runTool = (
	doc: CanvasDoc,
	toolName: string,
	args: Record<string, unknown>,
): CanvasDoc => {
	const descriptor = standardCanvasToolSet.descriptors.find(
		(candidate) => candidate.name === toolName,
	);
	if (descriptor === undefined) {
		throw new Error(`no tool ${toolName}`);
	}
	const op = descriptor.toOp(args);
	if (!isAiDocOp(op)) {
		throw new Error(`${toolName} is no document tool`);
	}
	let currentDoc = structuredClone(doc);
	const outcome = applyCanvasOp(
		op,
		{
			getDoc: () => currentDoc,
			replaceDoc: (replacement) => {
				currentDoc = replacement;
			},
		},
		createCanvasOpHistory(),
		standardDocOps,
		standardCanvasToolSet,
	);
	if (!outcome.ok) {
		throw new Error(`${toolName} failed: ${outcome.text}`);
	}
	return currentDoc;
};

/** Loads the file, runs one tool on it and writes the result back through the check. */
const editFile = async (
	path: string,
	toolName: string,
	args: Record<string, unknown>,
): Promise<void> => {
	const loaded = await loadCanvasFile(path);
	const editedDoc = runTool(loaded.doc, toolName, args);
	await saveCanvasFile(path, editedDoc, { validatorName, loaded });
};

const readRoot = async (path: string): Promise<Record<string, unknown>[]> =>
	(JSON.parse(await readFile(path, "utf8")) as CanvasFileContent).root;

const readById = async (
	path: string,
	id: string,
): Promise<Record<string, unknown>> => {
	const object = (await readRoot(path)).find(
		(candidate) => candidate.id === id,
	);
	if (object === undefined) {
		throw new Error(`no ${id} in the file`);
	}
	return object;
};

/** The ids diagnoseDoc warns about as past the bound. */
const diagnoseOverMax = async (path: string): Promise<string[]> =>
	diagnoseDoc((await loadCanvasFile(path)).doc)
		.filter((diagnostic) => diagnostic.message.includes("past the 1000000 px"))
		.map((diagnostic) => diagnostic.objectId ?? "");

const box = { id: "box", type: "rect", x: 0, y: 0, width: 40, height: 40 };
const farBox = {
	id: "far",
	type: "rect",
	x: 2000000,
	y: 0,
	width: 40,
	height: 40,
};

describe("checkCanvasWrite: the bound on coordinates and sizes", () => {
	it("refuses an edit whose arguments are inside the bound but whose result is not, leaving the file as it was", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [],
		});
		const loaded = await loadCanvasFile(path);
		const editedDoc = runTool(loaded.doc, "add_objects", {
			objects: [
				{ type: "ellipse", x: 1000000, y: 0, width: 1000000, height: 40 },
			],
		});

		const refusal = await saveCanvasFile(path, editedDoc, {
			validatorName,
			loaded,
		}).catch((error: unknown) => error);

		expect(refusal).toBeInstanceOf(IntroducedDiagnosticsError);
		expect((refusal as Error).message).toBe(
			"refused to write (the edit would take these past 1000000 px either way, the most a stored coordinate or size may be):\n- ellipse-1 (ellipse) root[0].cx: 1500000",
		);
		expect(await readFile(path, "utf8")).toBe(loaded.text);
	});

	it("writes a shape whose values are exactly the bound", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [],
		});

		await editFile(path, "add_objects", {
			objects: [
				{ type: "rect", x: -1000000, y: 0, width: 1000000, height: 40 },
			],
		});

		expect(await readRoot(path)).toMatchObject([
			{ x: -1000000, width: 1000000 },
		]);
	});

	it("refuses a new file holding a shape past the bound", () => {
		const doc = {
			version: 1,
			root: [farBox],
		} as unknown as CanvasDoc;

		expect(() =>
			checkCanvasWrite(serializeCanvasFile(doc), {
				validatorName,
				isNewFile: true,
			}),
		).toThrow(IntroducedDiagnosticsError);
	});

	it("tells a connector refused for its corners to put the far shape back first", () => {
		const doc = {
			version: 1,
			root: [
				box,
				{
					id: "link",
					type: "connector",
					source: { owner: { id: "box" }, anchor: { kind: "center" } },
					target: { anchor: { kind: "free", point: { x: 10, y: 10 } } },
					points: [{ x: 2000000, y: 0 }],
				},
			],
		} as unknown as CanvasDoc;

		expect(() =>
			checkCanvasWrite(serializeCanvasFile(doc), {
				validatorName,
				isNewFile: true,
			}),
		).toThrow(
			/link \(connector\) root\[1\]\.points\[0\]\.x: 2000000\nA connector's corners follow the shapes it joins: put a shape that far off back first\.$/,
		);
	});

	it("refuses a shape taken past the bound inside a canvas object, naming the canvas", () => {
		const doc = {
			version: 1,
			root: [
				{
					id: "canvas-1",
					type: "canvas",
					x: 0,
					y: 0,
					width: 400,
					height: 300,
					doc: { version: 1, root: [farBox] },
				},
			],
		} as unknown as CanvasDoc;

		expect(() =>
			checkCanvasWrite(serializeCanvasFile(doc), {
				validatorName,
				isNewFile: true,
			}),
		).toThrow(
			/^refused to write .*\n- far \(rect, inside canvas canvas-1\) root\[0\]\.x: 2000000$/s,
		);
	});

	it("skips the bound, and only the bound, when told to", () => {
		const doc = { version: 1, root: [farBox] } as unknown as CanvasDoc;
		const duplicated = {
			version: 1,
			root: [farBox, farBox],
		} as unknown as CanvasDoc;

		expect(
			checkCanvasWrite(serializeCanvasFile(doc), {
				validatorName,
				isNewFile: true,
				skipsGeometryMaxCheck: true,
			}),
		).toBeNull();
		expect(() =>
			checkCanvasWrite(serializeCanvasFile(duplicated), {
				validatorName,
				isNewFile: true,
				skipsGeometryMaxCheck: true,
			}),
		).toThrow(/would add this to what check_this reports/);
	});

	describe("a file already holding a shape past the bound", () => {
		let path: string;

		beforeEach(async () => {
			path = await workspace.writeDoc("target.jis", {
				version: 1,
				root: [box, farBox],
			});
		});

		it("takes an edit of another shape", async () => {
			await editFile(path, "set_positions", {
				entries: [{ id: "box", x: 100 }],
			});

			expect(await readById(path, "box")).toMatchObject({ x: 100 });
		});

		it("takes that shape moved further out", async () => {
			await editFile(path, "translate_objects", {
				ids: ["far"],
				deltaX: 500000,
				deltaY: 0,
			});

			expect(await readById(path, "far")).toMatchObject({ x: 2500000 });
		});

		it("takes it reordered and grouped, matched by id rather than place", async () => {
			await editFile(path, "reorder_objects", {
				ids: ["far"],
				action: "sendToBack",
			});
			await editFile(path, "group_objects", { ids: ["far", "box"] });

			const [group] = await readRoot(path);
			expect(group).toMatchObject({ type: "group" });
			expect(await diagnoseOverMax(path)).toEqual(["far"]);
		});

		it("refuses another shape taken past the bound, naming only it", async () => {
			const loaded = await loadCanvasFile(path);
			const editedDoc = runTool(loaded.doc, "translate_objects", {
				ids: ["box", "far"],
				deltaX: 0,
				deltaY: 1000001,
			});

			await expect(
				saveCanvasFile(path, editedDoc, { validatorName, loaded }),
			).rejects.toThrow(
				"refused to write (the edit would take these past 1000000 px either way, the most a stored coordinate or size may be):\n- box (rect) root[0].y: 1000001",
			);
		});

		it("refuses a shape of another type put in its place under its id", async () => {
			const loaded = await loadCanvasFile(path);
			const replacedDoc = {
				version: 1,
				root: [
					box,
					{ id: "far", type: "ellipse", cx: 2000000, cy: 0, rx: 20, ry: 20 },
				],
			} as unknown as CanvasDoc;

			await expect(
				saveCanvasFile(path, replacedDoc, { validatorName, loaded }),
			).rejects.toThrow(/- far \(ellipse\) root\[1\]\.cx: 2000000$/);
		});

		it("takes it moved back inside, after which the warning is gone", async () => {
			await editFile(path, "set_positions", {
				entries: [{ id: "far", x: 200 }],
			});

			expect(await readById(path, "far")).toMatchObject({ x: 200 });
			expect(await diagnoseOverMax(path)).toEqual([]);
		});
	});
});

describe("the fixes diagnoseDoc advises, done in order through the write-back", () => {
	it("an ellipse with a radius past the bound: resize_objects, then set_positions", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [
				{ id: "oval", type: "ellipse", cx: 0, cy: 0, rx: 2000000, ry: 50 },
			],
		});
		expect(await diagnoseOverMax(path)).toEqual(["oval"]);

		// Keeping the top-left of a box 4000000 wide puts the centre near -2000000.
		await editFile(path, "resize_objects", {
			entries: [{ id: "oval", width: 160, height: 100 }],
		});
		expect(await diagnoseOverMax(path)).toEqual(["oval"]);
		await editFile(path, "set_positions", {
			entries: [{ id: "oval", x: 0, y: 0 }],
		});

		expect(await readById(path, "oval")).toMatchObject({
			cx: 80,
			cy: 50,
			rx: 80,
			ry: 50,
		});
		expect(await diagnoseOverMax(path)).toEqual([]);
	});

	it("an ellipse whose box is not finite: delete_objects, then add_objects", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [{ id: "oval", type: "ellipse", cx: 0, cy: 0, rx: 1e308, ry: 50 }],
		});
		const loaded = await loadCanvasFile(path);
		expect(() =>
			runTool(loaded.doc, "resize_objects", {
				entries: [{ id: "oval", width: 160 }],
			}),
		).toThrow(/too large to be finite/);

		await editFile(path, "delete_objects", { ids: ["oval"] });
		await editFile(path, "add_objects", {
			objects: [{ type: "ellipse", x: 0, y: 0, width: 160, height: 100 }],
		});

		expect(await diagnoseOverMax(path)).toEqual([]);
	});

	it("a polyline with one vertex off: set_points_many", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [
				{
					id: "line",
					type: "polyline",
					points: [
						{ x: 0, y: 0 },
						{ x: 100, y: 0 },
						{ x: 2000000, y: 50 },
					],
				},
			],
		});
		expect(await diagnoseOverMax(path)).toEqual(["line"]);

		await editFile(path, "set_points_many", {
			entries: [
				{
					id: "line",
					points: [
						{ x: 0, y: 0 },
						{ x: 100, y: 0 },
						{ x: 200, y: 50 },
					],
				},
			],
		});

		expect(await diagnoseOverMax(path)).toEqual([]);
	});

	it("a connector with a corner off: update_connectors with points", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [
				box,
				{ id: "other", type: "rect", x: 200, y: 0, width: 40, height: 40 },
				{
					id: "link",
					type: "connector",
					source: { owner: { id: "box" }, anchor: { kind: "center" } },
					target: { owner: { id: "other" }, anchor: { kind: "center" } },
					routing: "straight",
					points: [{ x: 100, y: 2000000 }],
				},
			],
		});
		expect(await diagnoseOverMax(path)).toEqual(["link"]);

		await editFile(path, "update_connectors", {
			entries: [{ id: "link", points: [{ x: 100, y: 100 }] }],
		});

		expect(await readById(path, "link")).toMatchObject({
			points: [{ x: 100, y: 100 }],
		});
		expect(await diagnoseOverMax(path)).toEqual([]);
	});

	it("a connector with a free end and its label off: update_connectors with targetPoint and labelOffset", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [
				box,
				{
					id: "link",
					type: "connector",
					source: { owner: { id: "box" }, anchor: { kind: "center" } },
					target: {
						anchor: { kind: "free", point: { x: 2000000, y: 0 } },
					},
					label: { text: "go", offset: 2000000 },
				},
			],
		});
		expect(await diagnoseOverMax(path)).toEqual(["link"]);

		await editFile(path, "update_connectors", {
			entries: [{ id: "link", targetPoint: { x: 300, y: 0 }, labelOffset: 10 }],
		});

		expect(await diagnoseOverMax(path)).toEqual([]);
	});

	it("a block text too wide: resize_objects", async () => {
		const path = await workspace.writeDoc("target.jis", {
			version: 1,
			root: [
				{
					id: "note",
					type: "text",
					x: 0,
					y: 0,
					width: 2000000,
					textLayout: "block",
					text: "hi",
				},
			],
		});
		expect(await diagnoseOverMax(path)).toEqual(["note"]);

		await editFile(path, "resize_objects", {
			entries: [{ id: "note", width: 200 }],
		});

		expect(await diagnoseOverMax(path)).toEqual([]);
	});
});
