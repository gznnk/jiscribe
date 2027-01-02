// A tool's write has to be spelled the way the canvas saves it. A person's save in
// the viewer writes back every object, the ones they never touched included, and
// the change log (canvasChangeLog.ts) reads any difference as that person's edit,
// which undo then refuses to take back.
//
// The canvas exports no whole-document save, so each object goes through the parts
// of it that decide the spelling: the mapper's toState, the content resizer the load
// runs right after it (canvasToState), and the mapper's toDoc, a group's members one
// by one. What the reducer derives on a commit (a connector's vertices realigned to
// its ends) is not part of it.
//
// The document a tool leaves is read back the way the viewer reads it: serialized,
// then parsed by the viewer's own parser, as the change log reads the file too.

import { isAiDocOp } from "@jiscribe/ai-tools";
import { applyCanvasOp, createCanvasOpHistory } from "@jiscribe/ai-tools/apply";
import { createCanvasRegistries } from "@jiscribe/canvas";
import {
	builtinObjectDocDefinitions,
	type CanvasDoc,
	diffCanvasDocs,
	isSingleBodyText,
	type ObjectDoc,
	type ObjectDocDefinition,
} from "@jiscribe/doc";
import { standardDocPlugins } from "@jiscribe/standard-shapes/doc";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { canvasToolSet, docOps } from "../canvasDefinitions";
import { createEmptyCanvasDoc } from "../canvasStore";
import { canvasParser, plugins } from "../viewer/canvasPlugins";

const registries = createCanvasRegistries({ plugins });

/** One tool call: the tool's name and its arguments as a model would send them. */
type ToolCall = { tool: string; args: Record<string, unknown> };

/** One case of a tool: the calls that set the document up, then the call checked. */
type ToolCase = {
	label: string;
	prepare?: readonly ToolCall[];
	args: Record<string, unknown>;
};

/** Every object definition the server's tool set knows, built-ins first. */
const objectDefinitions: readonly [string, ObjectDocDefinition][] = [
	...Object.entries(builtinObjectDocDefinitions),
	...standardDocPlugins.flatMap((plugin) =>
		Object.entries(plugin.objects ?? {}).flatMap(
			([type, definition]): [string, ObjectDocDefinition][] =>
				definition === undefined ? [] : [[type, definition]],
		),
	),
];

/** The types add_objects offers (toCanvasCapabilities draws the same line). */
const creatableTypes = objectDefinitions
	.filter(([, definition]) => definition.factory !== undefined)
	.map(([type]) => type);

const singleBodyTypes = objectDefinitions
	.filter(
		([, definition]) =>
			definition.factory !== undefined &&
			isSingleBodyText(definition.features.text),
	)
	.map(([type]) => type);

/** An add_objects entry for `type` at the `index`-th slot of a grid of fractional corners. */
const gridEntry = (
	type: string,
	index: number,
	extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
	type,
	x: 2000.123456 + (index % 8) * 300,
	y: 2000.000049 + Math.floor(index / 8) * 300,
	...extra,
});

/** Drops the height of `id`, which then follows its text. */
const autoHeightOf = (id: string): ToolCall => ({
	tool: "set_height_mode",
	args: { ids: [id], mode: "auto" },
});

/** Turns `id` to `rotation` degrees. */
const turn = (id: string, rotation: number): ToolCall => ({
	tool: "set_rotation",
	args: { ids: [id], rotation },
});

/** Groups rect-1 and ellipse-1 as group-1. */
const groupTwo: ToolCall = {
	tool: "group_objects",
	args: { ids: ["rect-1", "ellipse-1"] },
};

/**
 * The document every case starts from, written by the tools themselves: one object of
 * each geometry, the plugin shapes the plugin tools act on (an entity with two
 * columns), and two connectors.
 */
const BASE_CALLS: readonly ToolCall[] = [
	{
		tool: "add_objects",
		args: {
			objects: [
				{ type: "rect", x: 0, y: 0, width: 120, height: 60, text: "A" },
				{ type: "rect", x: 300, y: 0, text: "B" },
				{ type: "ellipse", x: 0, y: 200, width: 120, height: 60, text: "C" },
				{ type: "polygon", x: 300, y: 200 },
				{ type: "polyline", x: 0, y: 400 },
				{ type: "text", x: 300, y: 400, text: "label" },
				{
					type: "text",
					x: 0,
					y: 500,
					text: "a body that wraps",
					textLayout: "block",
					width: 160,
				},
				{ type: "table", x: 600, y: 0 },
				{ type: "erEntity", x: 600, y: 300 },
				{ type: "record", x: 1000, y: 0 },
			],
		},
	},
	{
		tool: "connect_many",
		args: {
			entries: [
				{ sourceId: "rect-1", targetId: "rect-2" },
				{
					sourceId: "rect-1",
					targetId: "ellipse-1",
					sourceAnchor: "bottomCenter",
					targetAnchor: "topCenter",
				},
			],
		},
	},
	{
		tool: "er_entity_insert_columns",
		args: {
			id: "erEntity-1",
			at: 0,
			columns: [{ key: "PK", name: "id" }, { name: "email" }],
		},
	},
];

/**
 * The cases per tool. A tool missing here fails the run (see the last test), so a tool
 * added to the set has to say what it writes.
 */
const TOOL_CASES: Readonly<Record<string, readonly ToolCase[]>> = {
	add_objects: [
		{
			label:
				"a turned rect whose height follows its text, at a fractional corner",
			args: {
				objects: [
					{
						type: "rect",
						x: 10.123456,
						y: 20.654321,
						width: 100.333333,
						text: "a label that wraps onto a few lines",
						autoHeight: true,
						rotation: 33.3,
					},
				],
			},
		},
		{
			label: "every creatable type, no text given, at a fractional corner",
			args: {
				objects: creatableTypes.map((type, index) => gridEntry(type, index)),
			},
		},
		{
			label: "every single-body type with an empty text",
			args: {
				objects: singleBodyTypes.map((type, index) =>
					gridEntry(type, index, { text: "" }),
				),
			},
		},
		{
			label: "fractional sizes, vertices and angles",
			args: {
				objects: [
					{
						type: "rect",
						x: 0.123456,
						y: 0.000049,
						width: 100.333333,
						height: 50.666666,
						rotation: 359.9999,
						text: "r",
					},
					{
						type: "ellipse",
						x: 10.5,
						y: 20.25,
						width: 33.333333,
						height: 20.000001,
						rotation: -0.0001,
					},
					{
						type: "text",
						x: 5.555555,
						y: 7.777777,
						text: "turned",
						rotation: 12.34567,
					},
					{
						type: "text",
						x: 5.555555,
						y: 107.777777,
						text: "a block",
						textLayout: "block",
						width: 120.333333,
					},
					{
						type: "polygon",
						x: 0,
						y: 0,
						points: [
							{ x: 0.123456, y: 300 },
							{ x: 100, y: 300.000049 },
							{ x: 50.555556, y: 380 },
						],
					},
					{ type: "rect", x: 3.333333, y: 400, autoHeight: true, text: "auto" },
				],
				groupNewObjects: true,
			},
		},
	],
	connect_many: [
		{
			label:
				"centre, edge and connect-point anchors, fractional waypoints, a free end and a label",
			args: {
				entries: [
					{ sourceId: "rect-2", targetId: "ellipse-1" },
					{
						sourceId: "rect-2",
						targetId: "text-1",
						sourceAnchor: "rightCenter",
						targetAnchor: "leftCenter",
					},
					{
						sourceId: "rect-1",
						targetId: "rect-2",
						routing: "straight",
						points: [
							{ x: 150.123456, y: 30.000049 },
							{ x: 200.333333, y: 80.666666 },
						],
						label: "via",
						labelPosition: 0.333333,
						labelOffset: 4.444444,
					},
					{
						sourceId: "rect-1",
						targetPoint: { x: 50.123456, y: 700.000049 },
					},
				],
			},
		},
	],
	delete_objects: [
		{
			label: "a shape two connectors hang on",
			args: { ids: ["rect-2", "polygon-1"] },
		},
	],
	set_positions: [
		{
			label: "every geometry to a fractional corner",
			args: {
				entries: [
					{ id: "rect-1", x: 10.123456, y: 20.000049 },
					{ id: "ellipse-1", x: 10.123456 },
					{ id: "polygon-1", y: 220.333333 },
					{ id: "polyline-1", x: 3.333333, y: 401.666666 },
					{ id: "text-1", x: 310.123456 },
					{ id: "text-2", y: 510.000049 },
					{ id: "table-1", x: 610.123456 },
					{ id: "erEntity-1", y: 310.666666 },
					{ id: "record-1", x: 1010.123456, y: 0.333333 },
				],
			},
		},
	],
	translate_objects: [
		{
			label: "every geometry by a fractional delta",
			args: {
				ids: [
					"rect-1",
					"ellipse-1",
					"polygon-1",
					"polyline-1",
					"text-1",
					"text-2",
					"table-1",
					"erEntity-1",
					"record-1",
				],
				deltaX: 0.123456,
				deltaY: 0.000049,
			},
		},
		{
			label: "a group by a fractional delta",
			prepare: [groupTwo],
			args: { ids: ["group-1"], deltaX: 1.333333, deltaY: 2.666666 },
		},
	],
	resize_objects: [
		{
			label: "boxes, vertices and a block text's width to fractional extents",
			args: {
				entries: [
					{ id: "rect-1", width: 100.333333, height: 33.333333 },
					{ id: "ellipse-1", width: 33.333333 },
					{ id: "polygon-1", width: 33.333333, height: 66.666666 },
					{ id: "text-2", width: 150.123456 },
				],
			},
		},
		{
			label: "a group to a fractional extent",
			prepare: [groupTwo],
			args: { entries: [{ id: "group-1", width: 133.333333 }] },
		},
		{
			label: "a turned rect stating no height, by its width",
			prepare: [autoHeightOf("rect-2"), turn("rect-2", 70)],
			args: { entries: [{ id: "rect-2", width: 133.333333 }] },
		},
	],
	set_height_mode: [
		{
			label: "auto",
			args: { ids: ["rect-1"], mode: "auto" },
		},
		{
			label: "fixed at a fractional height",
			prepare: [
				{ tool: "set_height_mode", args: { ids: ["rect-1"], mode: "auto" } },
			],
			args: { ids: ["rect-1"], mode: "fixed", height: 64.123456 },
		},
		{
			label: "auto on a turned rect",
			prepare: [turn("rect-1", 37.5)],
			args: { ids: ["rect-1"], mode: "auto" },
		},
		{
			label: "fixed on a turned rect stating no height",
			prepare: [turn("rect-1", 37.5), autoHeightOf("rect-1")],
			args: { ids: ["rect-1"], mode: "fixed", height: 64.123456 },
		},
	],
	set_rotation: [
		{
			label: "a rect stating no height, to a fractional angle",
			prepare: [autoHeightOf("rect-2")],
			args: { ids: ["rect-2"], rotation: 33.33333 },
		},
		{
			label: "a group holding a rect stating no height",
			prepare: [autoHeightOf("rect-1"), turn("rect-1", 20), groupTwo],
			args: { ids: ["group-1"], rotation: 45.5 },
		},
		{
			label: "just short of a whole turn",
			args: { ids: ["rect-1", "ellipse-1", "text-1"], rotation: 359.9999 },
		},
		{
			label: "just short of upright the other way",
			args: { ids: ["rect-1", "text-1", "table-1"], rotation: -0.0001 },
		},
		{
			label: "past the stored precision",
			args: {
				ids: ["rect-1", "text-1", "erEntity-1", "record-1"],
				rotation: 12.34567,
			},
		},
		{
			label: "a group",
			prepare: [groupTwo],
			args: { ids: ["group-1"], rotation: 33.333333 },
		},
	],
	set_points_many: [
		{
			label: "fractional vertices",
			args: {
				entries: [
					{
						id: "polygon-1",
						points: [
							{ x: 300.123456, y: 200 },
							{ x: 400, y: 200.000049 },
							{ x: 350.555556, y: 280.333333 },
						],
					},
					{
						id: "polyline-1",
						points: [
							{ x: 0.123456, y: 400 },
							{ x: 100.666666, y: 450.000049 },
						],
					},
				],
			},
		},
	],
	reorder_objects: [
		{ label: "to the front", args: { ids: ["rect-1"], placement: "front" } },
	],
	set_style: [
		{
			label: "fill, stroke and type size",
			args: {
				ids: ["rect-1", "ellipse-1", "text-1"],
				fill: "#ffeeaa",
				strokeWidth: 1.5,
				fontSize: 13.5,
			},
		},
	],
	set_background: [{ label: "a colour", args: { color: "#fafafa" } }],
	set_document_view: [
		{
			label: "padding and how it opens",
			args: { padding: { top: 10, left: 20 }, open: "fit-all" },
		},
	],
	set_meta: [
		{
			label: "the document's and an object's",
			args: { name: "Diagram", description: "what it shows" },
		},
		{ label: "an object's", args: { id: "rect-1", name: "start" } },
	],
	set_extra_props: [
		{
			label: "a text switched to the block layout",
			args: { id: "text-1", extraProps: { textLayout: "block", width: 200 } },
		},
	],
	set_texts: [
		{
			label: "emptied, rewritten, a label and a slot",
			args: {
				entries: [
					{ id: "rect-1", text: "" },
					{ id: "ellipse-1", text: "new" },
					{ id: "text-1", text: "" },
					{ id: "connector-1", text: "flows" },
					{ id: "record-1", text: "User", slot: "name" },
				],
			},
		},
	],
	set_text_styles: [
		{
			label: "a stretch of a body and of a label",
			prepare: [
				{
					tool: "set_texts",
					args: { entries: [{ id: "connector-1", text: "flows" }] },
				},
			],
			args: {
				entries: [
					{ id: "rect-1", match: "A", fontWeight: "bold" },
					{ id: "connector-1", match: "flows", fontStyle: "italic" },
				],
			},
		},
	],
	update_connectors: [
		{
			label:
				"fractional waypoints, waypoints taken back, re-anchored and a label placed",
			prepare: [
				{
					tool: "set_texts",
					args: { entries: [{ id: "connector-1", text: "flows" }] },
				},
			],
			args: {
				entries: [
					{
						id: "connector-1",
						routing: "straight",
						points: [{ x: 210.123456, y: 30.000049 }],
						labelPosition: 0.333333,
					},
					{ id: "connector-2", points: [] },
				],
			},
		},
		{
			label: "re-anchored onto the ellipse's sides",
			args: {
				entries: [
					{
						id: "connector-2",
						sourceAnchor: "rightCenter",
						targetAnchor: "leftCenter",
					},
				],
			},
		},
	],
	align_objects: [
		{
			label: "centres",
			args: {
				ids: ["rect-1", "ellipse-1", "text-1", "polygon-1"],
				edge: "centerX",
			},
		},
	],
	distribute_objects: [
		{
			label: "a fractional gap",
			args: {
				ids: ["rect-1", "rect-2", "table-1", "record-1"],
				axis: "horizontal",
				spacing: 10.333333,
			},
		},
	],
	layout_objects: [{ label: "the whole document", args: { direction: "LR" } }],
	route_connectors: [{ label: "every connector", args: {} }],
	group_objects: [
		{ label: "two shapes", args: { ids: ["rect-1", "ellipse-1"] } },
	],
	dissolve_groups: [
		{ label: "a group", prepare: [groupTwo], args: { ids: ["group-1"] } },
	],
	add_to_group: [
		{
			label: "a shape into a group",
			prepare: [groupTwo],
			args: { groupId: "group-1", ids: ["text-1"] },
		},
	],
	remove_from_group: [
		{
			label: "a shape out of a group of three",
			prepare: [
				{
					tool: "group_objects",
					args: { ids: ["rect-1", "ellipse-1", "text-1"] },
				},
			],
			args: { ids: ["text-1"] },
		},
	],
	er_entity_set_texts: [
		{
			label: "a column",
			args: {
				id: "erEntity-1",
				columns: [{ column: 0, key: "PK", name: "id", type: "bigint" }],
			},
		},
	],
	er_entity_set_text_style: [
		{
			label: "the title",
			args: { id: "erEntity-1", title: true, fontWeight: "bold" },
		},
	],
	er_entity_insert_columns: [
		{
			label: "a column",
			args: { id: "erEntity-1", at: 0, columns: [{ name: "created_at" }] },
		},
	],
	er_entity_delete_columns: [
		{
			label: "a column",
			args: { id: "erEntity-1", column: 0 },
		},
	],
	er_entity_move_columns: [
		{
			label: "a column",
			args: { id: "erEntity-1", column: 0, to: 1 },
		},
	],
	table_insert_tracks: [
		{ label: "a row", args: { id: "table-1", axis: "row", at: 1 } },
	],
	table_delete_tracks: [
		{
			label: "a column",
			args: { id: "table-1", axis: "column", indices: [0] },
		},
	],
	table_fill_cells: [
		{
			label: "a block of cells",
			args: { id: "table-1", row: 0, column: 0, values: [["a", "b"]] },
		},
	],
	table_clear_cells: [
		{
			label: "a filled cell",
			prepare: [
				{
					tool: "table_fill_cells",
					args: { id: "table-1", row: 0, column: 0, values: [["a"]] },
				},
			],
			args: { id: "table-1", row: 0, column: 0 },
		},
	],
	table_set_cell_style: [
		{
			label: "a cell's fill",
			args: { id: "table-1", row: 0, column: 0, fill: "#eeeeee" },
		},
	],
	table_set_text_style: [
		{
			label: "a stretch of a cell",
			prepare: [
				{
					tool: "table_fill_cells",
					args: { id: "table-1", row: 0, column: 0, values: [["abc"]] },
				},
			],
			args: {
				id: "table-1",
				row: 0,
				column: 0,
				match: "b",
				fontWeight: "bold",
			},
		},
	],
	table_set_track_sizes: [
		{
			label: "a column's width",
			args: { id: "table-1", axis: "column", sizes: [{ index: 0, size: 140 }] },
		},
	],
	record_set_compartments: [
		{
			label: "operations added",
			args: { id: "record-1", operations: ["+ save(): void"] },
		},
		{
			label: "rows at a type size whose line heights sum to a float tail",
			prepare: [
				{ tool: "set_style", args: { ids: ["record-1"], fontSize: 13.3 } },
			],
			args: {
				id: "record-1",
				attributes: ["- a: string", "- b: string", "- c: string"],
			},
		},
	],
};

/** The tools that write the document; screen tools and undo have their own paths. */
const documentWritingTools = canvasToolSet.descriptors.filter(
	(descriptor) =>
		!descriptor.isReadOnly &&
		!descriptor.drives.some(
			(ref) => ref === "agent" || ref.startsWith("handle."),
		),
);

/** Runs one tool on `doc` as the server would, failing the test on a refusal. */
const runTool = (doc: CanvasDoc, call: ToolCall): CanvasDoc => {
	const descriptor = canvasToolSet.descriptors.find(
		({ name }) => name === call.tool,
	);
	if (descriptor === undefined) {
		throw new Error(`no tool ${call.tool}`);
	}
	const op = descriptor.toOp(
		z.object(descriptor.inputSchema).strict().parse(call.args),
	);
	if (!isAiDocOp(op)) {
		throw new Error(`${call.tool} is a screen tool`);
	}
	let nextDoc = doc;
	const outcome = applyCanvasOp(
		op,
		{
			getDoc: () => nextDoc,
			replaceDoc: (replacement) => {
				nextDoc = replacement;
			},
		},
		createCanvasOpHistory(),
		docOps,
		canvasToolSet,
	);
	if (!outcome.ok) {
		throw new Error(`${call.tool} refused: ${outcome.text}`);
	}
	return nextDoc;
};

/** The document as the viewer reads it off the file. */
const readAsViewer = (doc: CanvasDoc): CanvasDoc => {
	const parsed = canvasParser.parse(JSON.stringify(doc));
	if (parsed.kind !== "ok") {
		throw new Error(`the viewer cannot parse the document: ${parsed.kind}`);
	}
	return parsed.doc;
};

/** One object as a save that leaves it alone writes it back. */
const saveUntouched = (objectDoc: ObjectDoc): ObjectDoc => {
	const mapped = registries.objectMapper.toState(objectDoc);
	const loaded =
		registries.objectContentResizer.get(mapped.type)?.(mapped, {}) ?? mapped;
	const saved = registries.objectMapper.toDoc(loaded);
	const children = (objectDoc as { children?: unknown }).children;
	return Array.isArray(children)
		? ({
				...saved,
				children: (children as ObjectDoc[]).map(saveUntouched),
			} as ObjectDoc)
		: saved;
};

/** What a save that leaves every object alone would change, per object. */
const listSaveChanges = (doc: CanvasDoc) => {
	const saved: CanvasDoc = { ...doc, root: doc.root.map(saveUntouched) };
	const diff = diffCanvasDocs(doc, saved);
	return [...diff.added, ...diff.removed].length > 0
		? [{ id: "(added or removed)", keys: [] }]
		: diff.changed.map(({ id, keys, before, after }) => ({
				id,
				keys: Object.fromEntries(
					keys.map((key) => [
						key,
						{
							before: (before as Record<string, unknown>)[key],
							after: (after as Record<string, unknown>)[key],
						},
					]),
				),
			}));
};

const baseDoc = BASE_CALLS.reduce(runTool, createEmptyCanvasDoc());

describe("a save that leaves a tool's write alone", () => {
	it("writes the starting document back unchanged", () => {
		expect(listSaveChanges(readAsViewer(baseDoc))).toEqual([]);
	});

	describe.each(
		documentWritingTools.flatMap(({ name }) =>
			(TOOL_CASES[name] ?? []).map((toolCase) => ({ tool: name, toolCase })),
		),
	)("$tool: $toolCase.label", ({ tool, toolCase }) => {
		it("writes the document back unchanged", () => {
			const preparedDoc = (toolCase.prepare ?? []).reduce(
				runTool,
				structuredClone(baseDoc),
			);
			const writtenDoc = runTool(preparedDoc, { tool, args: toolCase.args });

			expect(listSaveChanges(readAsViewer(writtenDoc))).toEqual([]);
		});
	});

	it("has a case for every tool that writes the document", () => {
		expect(
			documentWritingTools
				.map(({ name }) => name)
				.filter((name) => TOOL_CASES[name] === undefined),
		).toEqual([]);
	});
});
