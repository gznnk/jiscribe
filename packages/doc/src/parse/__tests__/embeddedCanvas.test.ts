import { describe, expect, it } from "vitest";

import type { EmbeddedCanvasDoc } from "../../model/objects/primitives/EmbeddedCanvasDoc";
import { OVER_ARGUMENT_LIMIT } from "../../ops/__tests__/support/overArgumentLimit";
import { createDocValidatorRegistry } from "../../registries/ObjectDocValidatorRegistry";
import { checkEmbeddedDoc } from "../checkEmbeddedDoc";
import { MAX_NESTING_DEPTH } from "../checkNestingDepth";
import type { CanvasParseResult } from "../createCanvasParser";
import { createCanvasParser } from "../createCanvasParser";

// The `canvas` type holds a whole document under `doc` (ObjectFeatures.embeddedDoc).
// Every stage of the parser works on one document at a time and descends from it into
// the ones its canvases hold.

const rect = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	...over,
});

const connector = (id: string, sourceId: string, targetId: string) => ({
	id,
	type: "connector",
	points: [],
	source: { owner: { id: sourceId }, anchor: { kind: "center" } },
	target: { owner: { id: targetId }, anchor: { kind: "center" } },
});

const group = (id: string, children: unknown[]) => ({
	id,
	type: "group",
	children,
});

const embeddedCanvas = (
	id: string,
	root: unknown[],
	over: Record<string, unknown> = {},
) => ({
	id,
	type: "canvas",
	x: 100,
	y: 80,
	width: 400,
	height: 260,
	doc: { version: 1, root },
	...over,
});

const file = (root: unknown[]) => ({ version: 1, root });

const parse = (doc: unknown): CanvasParseResult =>
	createCanvasParser().parse(JSON.stringify(doc));

/** The diagnostics of a result that is not ok, as path and message. */
const diagnosticsOf = (result: CanvasParseResult) =>
	result.kind === "structure-error" || result.kind === "semantic-error"
		? result.diagnostics.map(({ path, message }) => ({ path, message }))
		: [];

describe("parse: an embedded canvas", () => {
	it("reads a file holding one, with objects, a group and connectors inside and one ending on the frame from outside", () => {
		const doc = file([
			rect("outer"),
			embeddedCanvas("c1", [
				rect("a"),
				group("g1", [rect("b"), rect("c")]),
				connector("inner-link", "a", "b"),
			]),
			connector("outer-link", "outer", "c1"),
		]);

		const result = parse(doc);

		expect(result).toEqual({ kind: "ok", doc, warnings: [] });
	});

	it("accepts the embedded document's own background, view and meta", () => {
		const doc = file([
			embeddedCanvas("c1", [rect("a")], {
				doc: {
					version: 1,
					background: "#ffffff",
					view: {
						padding: { top: 20 },
						open: "fit-all",
						scroll: "content",
					},
					meta: { name: "Detail", owner: "host-key" },
					root: [rect("a")],
				},
			}),
		]);

		expect(parse(doc)).toEqual({ kind: "ok", doc, warnings: [] });
	});

	it("refuses a canvas without a doc", () => {
		const frame: Record<string, unknown> = embeddedCanvas("c1", []);
		delete frame.doc;

		expect(diagnosticsOf(parse(file([frame])))).toEqual([
			{
				path: "root[0].doc",
				message:
					"must be an object: the embedded document, with version and root",
			},
		]);
	});

	it("refuses an embedded document of another version, naming it by its full path", () => {
		const result = parse(
			file([embeddedCanvas("c1", [], { doc: { version: 2, root: [] } })]),
		);

		expect(result.kind).toBe("structure-error");
		expect(diagnosticsOf(result)).toEqual([
			{ path: "root[0].doc.version", message: "must be 1" },
		]);
	});

	it("names an embedded object's field by its full path", () => {
		const result = parse(
			file([
				rect("outer"),
				embeddedCanvas("c1", [rect("a"), rect("b", { width: "wide" })]),
			]),
		);

		expect(diagnosticsOf(result).map(({ path }) => path)).toEqual([
			"root[1].doc.root[1].width",
		]);
	});

	it("refuses an embedded document whose root is not an array", () => {
		const result = parse(
			file([embeddedCanvas("c1", [], { doc: { version: 1, root: {} } })]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{ path: "root[0].doc.root", message: "must be an array" },
		]);
	});

	it("refuses an unsafe embedded background beyond what the schema says", () => {
		const result = parse(
			file([
				embeddedCanvas("c1", [], {
					doc: { version: 1, background: "url(x)", root: [] },
				}),
			]),
		);

		expect(result.kind).toBe("structure-error");
		if (result.kind === "structure-error") {
			expect(result.diagnostics).toEqual([
				{
					path: "root[0].doc.background",
					message: "must be a safe CSS color value",
					severity: "error",
					beyondSchema: true,
				},
			]);
		}
	});

	it("reads canvases holding one another, straight in the document or in a group of it", () => {
		const doc = file([
			embeddedCanvas("c1", [
				rect("a"),
				embeddedCanvas("c2", [
					group("g1", [rect("b"), embeddedCanvas("c3", [rect("c")])]),
					connector("deep-link", "b", "c3"),
				]),
				connector("inner-link", "a", "c2"),
			]),
		]);

		expect(parse(doc)).toEqual({ kind: "ok", doc, warnings: [] });
	});

	it("names a field by its full path however deep its document sits", () => {
		const result = parse(
			file([
				embeddedCanvas("c1", [
					rect("a"),
					embeddedCanvas("c2", [
						embeddedCanvas("c3", [rect("b", { width: "wide" })], {
							doc: undefined,
						}),
						rect("d", { width: "wide" }),
					]),
				]),
			]),
		);

		expect(diagnosticsOf(result).map(({ path }) => path)).toEqual([
			"root[0].doc.root[1].doc.root[0].doc",
			"root[0].doc.root[1].doc.root[1].width",
		]);
	});

	it("accepts a canvas inside a group of the file's own document", () => {
		const doc = file([
			group("g1", [rect("a"), embeddedCanvas("c1", [rect("b")])]),
		]);

		expect(parse(doc)).toEqual({ kind: "ok", doc, warnings: [] });
	});

	it("refuses a connector inside a nested group", () => {
		const result = parse(
			file([
				embeddedCanvas("c1", [
					rect("a"),
					rect("b"),
					group("g1", [connector("link", "a", "b"), rect("c")]),
				]),
			]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[0].doc.root[2].children[0]",
				message:
					"connector must be a top-level entry of 'root', not inside a group's children",
			},
		]);
	});

	it("refuses an id used both outside and inside", () => {
		const result = parse(file([rect("a"), embeddedCanvas("c1", [rect("a")])]));

		expect(result.kind).toBe("semantic-error");
		expect(diagnosticsOf(result)).toEqual([
			{ path: "root[1].doc.root[0]", message: 'ID "a" is duplicated.' },
		]);
	});

	it("refuses an id two embedded documents share", () => {
		const result = parse(
			file([
				embeddedCanvas("c1", [rect("a")]),
				embeddedCanvas("c2", [rect("a")]),
			]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{ path: "root[1].doc.root[0]", message: 'ID "a" is duplicated.' },
		]);
	});

	it("refuses an id used again two documents down", () => {
		const result = parse(
			file([
				rect("a"),
				embeddedCanvas("c1", [embeddedCanvas("c2", [rect("a")])]),
			]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[1].doc.root[0].doc.root[0]",
				message: 'ID "a" is duplicated.',
			},
		]);
	});

	it("refuses a connector ending on an object of a canvas in its own document", () => {
		const result = parse(
			file([
				embeddedCanvas("c1", [
					rect("a"),
					embeddedCanvas("c2", [rect("b")]),
					connector("link", "a", "b"),
				]),
			]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[0].doc.root[2].target",
				message:
					'Endpoint owner ID "b" is in the canvas "c2": a connector attaches only to objects in its own document.',
			},
		]);
	});

	it("refuses a connector of the file's own document ending on an object inside a canvas", () => {
		const result = parse(
			file([
				rect("outer"),
				embeddedCanvas("c1", [rect("a")]),
				connector("link", "outer", "a"),
			]),
		);

		expect(result.kind).toBe("semantic-error");
		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[2].target",
				message:
					'Endpoint owner ID "a" is in the canvas "c1": a connector attaches only to objects in its own document.',
			},
		]);
	});

	it("refuses a connector inside a canvas ending on an object outside it", () => {
		const result = parse(
			file([
				rect("outer"),
				embeddedCanvas("c1", [rect("a"), connector("link", "a", "outer")]),
			]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[1].doc.root[1].target",
				message:
					'Endpoint owner ID "outer" is in the file\'s own document, outside this canvas: a connector attaches only to objects in its own document.',
			},
		]);
	});

	it("refuses a connector inside a canvas ending on the canvas holding it", () => {
		const result = parse(
			file([embeddedCanvas("c1", [rect("a"), connector("link", "a", "c1")])]),
		);

		expect(diagnosticsOf(result).map(({ path }) => path)).toEqual([
			"root[0].doc.root[1].target",
		]);
	});

	it("refuses an owner that exists nowhere in the file the plain way", () => {
		const result = parse(
			file([
				embeddedCanvas("c1", [rect("a"), connector("link", "a", "ghost")]),
			]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[0].doc.root[1].target",
				message: 'Endpoint owner ID "ghost" does not exist.',
			},
		]);
	});

	it("takes a turn off the frame, which is never turned", () => {
		const result = parse(file([embeddedCanvas("c1", [], { rotation: 30 })]));

		expect(result.kind).toBe("ok");
		if (result.kind === "ok") {
			expect("rotation" in result.doc.root[0]).toBe(false);
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].rotation",
			]);
		}
	});
});

describe("how deep an embedded document may nest", () => {
	/** An object holding an object, `depth` levels of them, itself included. */
	const nestObjects = (depth: number): object =>
		depth === 1 ? {} : { inner: nestObjects(depth - 1) };

	it("counts from the file's own document when parsed with the file", () => {
		// The file, its `root`, the canvas and its `doc` are above the embedded `meta`.
		const parseWithMeta = (depth: number) =>
			parse(
				file([
					embeddedCanvas("frame", [], {
						doc: { version: 1, meta: nestObjects(depth), root: [] },
					}),
				]),
			);

		expect(parseWithMeta(MAX_NESTING_DEPTH - 4).kind).toBe("ok");
		const result = parseWithMeta(MAX_NESTING_DEPTH - 3);
		expect(result.kind).toBe("structure-error");
		expect(diagnosticsOf(result)).toMatchObject([{ path: "root[0]" }]);
	});

	it("counts canvases holding one another, three levels each", () => {
		const nestCanvases = (count: number): unknown =>
			embeddedCanvas(`c${count}`, count === 1 ? [] : [nestCanvases(count - 1)]);
		// The file and its `root`, then a canvas, its `doc` and that one's `root`.
		const deepestCount = Math.floor((MAX_NESTING_DEPTH - 2) / 3);

		expect(parse(file([nestCanvases(deepestCount)])).kind).toBe("ok");
		expect(
			diagnosticsOf(parse(file([nestCanvases(deepestCount + 1)]))),
		).toMatchObject([{ path: "root[0]" }]);
	});

	it("refuses one checked on its own, counted from its own top", () => {
		const result = checkEmbeddedDoc(
			{ version: 1, meta: nestObjects(MAX_NESTING_DEPTH), root: [] },
			createDocValidatorRegistry(),
			new Set(),
		);

		expect(result.kind).toBe("structure-error");
		expect(diagnosticsOf(result)).toMatchObject([{ path: "meta" }]);
	});
});

describe("parse: each stage inside an embedded document", () => {
	const okResult = (doc: unknown) => {
		const result = parse(doc);
		if (result.kind !== "ok") {
			throw new Error(`expected ok, got ${result.kind}`);
		}
		return result;
	};

	const embeddedRootOf = (result: { doc: { root: unknown[] } }, index = 0) =>
		(result.doc.root[index] as { doc: { root: unknown[] } }).doc.root;

	it("migrates an old form inside it", () => {
		const result = okResult(
			file([embeddedCanvas("c1", [rect("a", { text: [] })])]),
		);

		expect(embeddedRootOf(result)).toEqual([rect("a")]);
		expect(result.warnings).toEqual([
			{
				path: "root[0].doc.root[0].text",
				message:
					"text was an empty list of runs: it is read as an empty text and the field is dropped on save.",
				severity: "warning",
				id: "a",
			},
		]);
	});

	it("strips an unknown enum value inside it, naming the inner object rather than the canvas", () => {
		const result = okResult(
			file([embeddedCanvas("c1", [rect("a", { strokeDashType: "wavy" })])]),
		);

		expect(embeddedRootOf(result)).toEqual([rect("a")]);
		expect(result.warnings).toEqual([
			expect.objectContaining({
				path: "root[0].doc.root[0].strokeDashType",
				id: "a",
			}),
		]);
	});

	it("keeps an unknown-type object inside it and drops one without an id, with the connector ending on it", () => {
		const result = okResult(
			file([
				embeddedCanvas("c1", [
					rect("a"),
					{ id: "u1", type: "hexagram" },
					{ type: "hexagram" },
					connector("to-opaque", "a", "u1"),
				]),
			]),
		);

		expect(embeddedRootOf(result)).toEqual([
			rect("a"),
			{ id: "u1", type: "hexagram" },
			connector("to-opaque", "a", "u1"),
		]);
		expect(result.warnings.map(({ path }) => path)).toEqual([
			"root[0].doc.root[1].type",
			"root[0].doc.root[2].type",
		]);
	});

	it("drops a connector inside it whose owner the strip removed", () => {
		const result = okResult(
			file([
				embeddedCanvas("c1", [
					rect("a"),
					{
						type: "hexagram",
						children: [{ id: "lost", type: "rect" }],
					},
					connector("to-lost", "a", "lost"),
				]),
			]),
		);

		expect(embeddedRootOf(result)).toEqual([rect("a")]);
		expect(result.warnings.map(({ path }) => path)).toEqual([
			"root[0].doc.root[1].type",
			"root[0].doc.root[2]",
		]);
	});

	it("strips an unknown view mode of the embedded document as a warning", () => {
		const result = okResult(
			file([
				embeddedCanvas("c1", [], {
					doc: { version: 1, view: { open: "fit-diagonal" }, root: [] },
				}),
			]),
		);

		expect((result.doc.root[0] as EmbeddedCanvasDoc).doc).toEqual({
			version: 1,
			view: {},
			root: [],
		});
		expect(result.warnings.map(({ path }) => path)).toEqual([
			"root[0].doc.view.open",
		]);
	});

	it("removes unknown keys of the embedded document, its view and its objects", () => {
		const result = okResult(
			file([
				embeddedCanvas("c1", [], {
					doc: {
						version: 1,
						zzRoot: 1,
						view: { zzView: 1, padding: { top: 4, zzPadding: 1 } },
						root: [rect("a", { zzObject: 1 })],
					},
				}),
			]),
		);

		expect((result.doc.root[0] as EmbeddedCanvasDoc).doc).toEqual({
			version: 1,
			view: { padding: { top: 4 } },
			root: [rect("a")],
		});
		expect(result.warnings.map(({ path }) => path)).toEqual([
			"root[0].doc.zzRoot",
			"root[0].doc.view.zzView",
			"root[0].doc.view.padding.zzPadding",
			"root[0].doc.root[0].zzObject",
		]);
		expect(result.warnings[0].message).toBe(
			'Unknown property "zzRoot" on the embedded document: it was ignored and will be dropped on save.',
		);
	});

	it("settles a group of one inside it", () => {
		const result = okResult(
			file([embeddedCanvas("c1", [group("g1", [rect("a")])])]),
		);

		expect(embeddedRootOf(result)).toEqual([rect("a")]);
		expect(result.warnings.map(({ path }) => path)).toEqual([
			"root[0].doc.root[0]",
		]);
	});

	it("runs every stage on the document of a canvas inside it", () => {
		const result = okResult(
			file([
				embeddedCanvas("c1", [
					embeddedCanvas("c2", [
						rect("migrated", { text: [] }),
						rect("stripped", { strokeDashType: "wavy" }),
						rect("trimmed", { sparkle: 1 }),
						group("alone", [rect("settled")]),
					]),
				]),
			]),
		);

		const middleDoc = (result.doc.root[0] as EmbeddedCanvasDoc).doc;
		expect((middleDoc.root[0] as EmbeddedCanvasDoc).doc.root).toEqual([
			rect("migrated"),
			rect("stripped"),
			rect("trimmed"),
			rect("settled"),
		]);
		const innerPath = "root[0].doc.root[0].doc.root";
		expect(result.warnings.map(({ path }) => path)).toEqual([
			`${innerPath}[0].text`,
			`${innerPath}[1].strokeDashType`,
			`${innerPath}[2].sparkle`,
			`${innerPath}[3]`,
		]);
	});
});

describe("parse: an embedded document with more diagnostics than a call can take as arguments", () => {
	const fileHoldingMany = (createEntry: (index: number) => unknown) =>
		file([
			embeddedCanvas(
				"c1",
				Array.from({ length: OVER_ARGUMENT_LIMIT }, (_, index) =>
					createEntry(index),
				),
			),
		]);

	it.each([
		[
			"migrates old forms",
			(index: number) => rect(`r${index}`, { text: [] }),
			".text",
		],
		["drops unknown objects", () => ({ type: "zzUnknown" }), ".type"],
		["drops empty groups", (index: number) => group(`g${index}`, []), ""],
	])(
		"%s inside it, with a warning each",
		(_name, createEntry, fieldPath) => {
			const result = parse(fileHoldingMany(createEntry));

			if (result.kind !== "ok") {
				throw new Error(`expected ok, got ${result.kind}`);
			}
			expect(result.warnings).toHaveLength(OVER_ARGUMENT_LIMIT);
			expect(result.warnings[OVER_ARGUMENT_LIMIT - 1].path).toBe(
				`root[0].doc.root[${OVER_ARGUMENT_LIMIT - 1}]${fieldPath}`,
			);
		},
		20_000,
	);

	it("reports every entry inside it that is not an object", () => {
		const diagnostics = diagnosticsOf(parse(fileHoldingMany(() => null)));

		expect(diagnostics).toHaveLength(OVER_ARGUMENT_LIMIT);
		expect(diagnostics[OVER_ARGUMENT_LIMIT - 1].path).toBe(
			`root[0].doc.root[${OVER_ARGUMENT_LIMIT - 1}]`,
		);
	}, 20_000);
});

describe("checkEmbeddedDoc", () => {
	const registry = createDocValidatorRegistry();

	it("hands back a normalized copy with the warnings of what changed, leaving the value alone", () => {
		const value = {
			version: 1,
			root: [rect("a", { strokeDashType: "wavy" }), group("g1", [rect("b")])],
		};
		const original = structuredClone(value);

		const result = checkEmbeddedDoc(value, registry, new Set());

		expect(value).toEqual(original);
		expect(result.kind).toBe("ok");
		if (result.kind === "ok") {
			expect(result.doc).toEqual({ version: 1, root: [rect("a"), rect("b")] });
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].strokeDashType",
				"root[1]",
			]);
		}
	});

	it("passes a valid document with no warning", () => {
		const value = {
			version: 1,
			root: [rect("a"), rect("b"), connector("link", "a", "b")],
		};

		expect(checkEmbeddedDoc(value, registry, new Set(["c1"]))).toEqual({
			kind: "ok",
			doc: value,
			warnings: [],
		});
	});

	it("refuses an id the rest of the file already uses", () => {
		const result = checkEmbeddedDoc(
			{ version: 1, root: [rect("a"), rect("taken")] },
			registry,
			new Set(["taken"]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[1]",
				message: 'ID "taken" is already used elsewhere in the file.',
			},
		]);
	});

	it("checks the document of a canvas it holds along with it", () => {
		const holding = (root: unknown[]) => ({
			version: 1,
			root: [embeddedCanvas("c2", root)],
		});

		expect(checkEmbeddedDoc(holding([rect("a")]), registry, new Set())).toEqual(
			{ kind: "ok", doc: holding([rect("a")]), warnings: [] },
		);
		expect(
			diagnosticsOf(
				checkEmbeddedDoc(
					holding([rect("taken")]),
					registry,
					new Set(["taken"]),
				),
			),
		).toEqual([
			{
				path: "root[0].doc.root[0]",
				message: 'ID "taken" is already used elsewhere in the file.',
			},
		]);
	});

	it("refuses a connector ending outside it", () => {
		const result = checkEmbeddedDoc(
			{ version: 1, root: [rect("a"), connector("link", "a", "outer")] },
			registry,
			new Set(["outer"]),
		);

		expect(diagnosticsOf(result)).toEqual([
			{
				path: "root[1].target",
				message: 'Endpoint owner ID "outer" does not exist.',
			},
		]);
	});

	it("refuses a value that is not a document", () => {
		expect(diagnosticsOf(checkEmbeddedDoc([], registry, new Set()))).toEqual([
			{ path: "/", message: "Document must be an object with a 'root' field" },
		]);
	});

	it("reads the value as the JSON a save would write", () => {
		const result = checkEmbeddedDoc(
			{ version: 1, meta: { name: new Date(0) }, root: [] },
			registry,
			new Set(),
		);

		expect(result.kind).toBe("ok");
		if (result.kind === "ok") {
			expect(result.doc.meta).toEqual({ name: "1970-01-01T00:00:00.000Z" });
		}
	});

	it("refuses a value that cannot be written as JSON", () => {
		const result = checkEmbeddedDoc(undefined, registry, new Set());

		expect(result.kind).toBe("structure-error");
		expect(diagnosticsOf(result)[0].path).toBe("/");
	});
});
