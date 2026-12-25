import {
	type AiCanvasOpOutcome,
	type CanvasToolArgs,
	type CanvasToolDescriptor,
	isAiDocOp,
	isCanvasHandleTool,
} from "@jiscribe/ai-tools";
import { applyCanvasOp, createCanvasOpHistory } from "@jiscribe/ai-tools/apply";
import {
	type AiHandleControl,
	applyHandleOp,
	captureCanvasImage,
} from "@jiscribe/ai-tools/client";
import {
	type CanvasDoc,
	describeCanvasOnlyRefusal,
	PAGE_PICTURE_REFUSAL,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { standardCanvasToolSet, standardDocOps } from "../canvasTools";
import { validateDoc } from "../validateDoc";

/** The page `body` with a title, running text and a list item, as a host would load it. */
const pageDocument = (): CanvasDoc => {
	const { doc } = validateDoc(
		JSON.stringify({
			version: 1,
			root: [
				{
					id: "body",
					type: "page",
					children: [
						{ id: "heading", type: "paragraph", kind: "title", text: "Plan" },
						{ id: "intro", type: "paragraph", text: "First words" },
						{ id: "item", type: "paragraph", kind: "bullet", text: "Milk" },
					],
				},
			],
		}),
	);
	return doc ?? expect.unreachable("the page document does not parse");
};

/**
 * What a tool does with a page document: its work, an answer that there is none of what it
 * asks for or writes, or a refusal.
 */
type PageBehaviour = "usable" | "empty" | "refused";

/**
 * Every tool of the standard set with what it does on {@link pageDocument}, and arguments
 * that would give it something to do there if anything would.
 */
const pageBehaviourByTool: Readonly<
	Record<string, { behaviour: PageBehaviour; args: CanvasToolArgs }>
> = {
	describe_canvas: { behaviour: "usable", args: {} },
	list_objects: { behaviour: "usable", args: {} },
	find_objects: { behaviour: "usable", args: { text: "words" } },
	get_object: { behaviour: "usable", args: { id: "intro" } },
	get_text: { behaviour: "usable", args: { id: "intro" } },
	get_z_order: { behaviour: "usable", args: { id: "intro" } },
	list_types: { behaviour: "usable", args: {} },
	set_texts: {
		behaviour: "usable",
		args: { entries: [{ id: "intro", text: "Other words" }] },
	},
	set_text_styles: {
		behaviour: "usable",
		args: { entries: [{ id: "intro", match: "words", fontWeight: "bold" }] },
	},
	delete_objects: { behaviour: "usable", args: { ids: ["intro"] } },
	reorder_objects: {
		behaviour: "usable",
		args: { ids: ["intro"], placement: "back" },
	},
	set_meta: { behaviour: "usable", args: { id: "intro", name: "Opening" } },
	set_extra_props: {
		behaviour: "usable",
		args: { id: "intro", extraProps: { kind: "heading1" } },
	},
	set_background: { behaviour: "usable", args: { color: "#fdf6e3" } },
	undo: { behaviour: "usable", args: {} },
	get_selection: { behaviour: "usable", args: {} },
	select_objects: { behaviour: "usable", args: { ids: ["intro"] } },
	get_interaction_status: { behaviour: "usable", args: {} },

	get_object_bounds: { behaviour: "empty", args: { id: "intro" } },
	get_combined_bounds: { behaviour: "empty", args: {} },
	get_connectors: { behaviour: "empty", args: { id: "intro" } },
	get_connected_objects: { behaviour: "empty", args: { id: "intro" } },
	get_parent_group: { behaviour: "empty", args: { id: "intro" } },
	set_style: { behaviour: "empty", args: { ids: ["intro"], fill: "#fff3cd" } },

	add_objects: {
		behaviour: "refused",
		args: { objects: [{ type: "rect", x: 0, y: 0 }] },
	},
	connect_many: {
		behaviour: "refused",
		args: { entries: [{ sourceId: "intro", targetId: "item" }] },
	},
	set_positions: {
		behaviour: "refused",
		args: { entries: [{ id: "intro", x: 0, y: 0 }] },
	},
	translate_objects: {
		behaviour: "refused",
		args: { ids: ["intro"], deltaX: 10, deltaY: 0 },
	},
	resize_objects: {
		behaviour: "refused",
		args: { entries: [{ id: "intro", width: 100 }] },
	},
	set_height_mode: {
		behaviour: "refused",
		args: { ids: ["intro"], mode: "auto" },
	},
	set_rotation: {
		behaviour: "refused",
		args: { ids: ["intro"], rotation: 45 },
	},
	set_points_many: {
		behaviour: "refused",
		args: {
			entries: [
				{
					id: "intro",
					points: [
						{ x: 0, y: 0 },
						{ x: 10, y: 10 },
						{ x: 0, y: 10 },
					],
				},
			],
		},
	},
	set_document_view: { behaviour: "refused", args: { open: "fit-all" } },
	update_connectors: {
		behaviour: "refused",
		args: { entries: [{ id: "intro", endArrow: "None" }] },
	},
	align_objects: {
		behaviour: "refused",
		args: { ids: ["intro", "item"], edge: "left" },
	},
	distribute_objects: {
		behaviour: "refused",
		args: { ids: ["heading", "intro", "item"], axis: "vertical" },
	},
	layout_objects: { behaviour: "refused", args: {} },
	route_connectors: { behaviour: "refused", args: {} },
	group_objects: { behaviour: "refused", args: { ids: ["intro", "item"] } },
	dissolve_groups: { behaviour: "refused", args: { ids: ["body"] } },
	add_to_group: {
		behaviour: "refused",
		args: { groupId: "body", ids: ["intro"] },
	},
	remove_from_group: { behaviour: "refused", args: { ids: ["intro"] } },
	get_group_members: { behaviour: "refused", args: { groupId: "body" } },

	capture_canvas: { behaviour: "refused", args: {} },
	measure_text: { behaviour: "refused", args: { id: "intro" } },
	find_overlaps: { behaviour: "refused", args: {} },
	measure_connector_path: { behaviour: "refused", args: { id: "intro" } },
	measure_visual_bounds: { behaviour: "refused", args: { ids: ["intro"] } },
	hit_test: { behaviour: "refused", args: { point: { x: 0, y: 0 } } },
	get_view: { behaviour: "refused", args: {} },
	to_world: { behaviour: "refused", args: { x: 0, y: 0 } },
	to_client: { behaviour: "refused", args: { x: 0, y: 0 } },
	center_view: { behaviour: "refused", args: { x: 0, y: 0 } },
	set_view: { behaviour: "refused", args: { minX: 0, minY: 0, zoom: 1 } },
	fit_view: { behaviour: "refused", args: { target: "all" } },

	table_read: { behaviour: "refused", args: { id: "intro" } },
	table_insert_tracks: {
		behaviour: "refused",
		args: { id: "intro", axis: "row", at: 0 },
	},
	table_delete_tracks: {
		behaviour: "refused",
		args: { id: "intro", axis: "row", indices: [0] },
	},
	table_fill_cells: {
		behaviour: "refused",
		args: { id: "intro", row: 0, column: 0, values: [["a"]] },
	},
	table_clear_cells: {
		behaviour: "refused",
		args: { id: "intro", row: 0, column: 0 },
	},
	table_set_track_sizes: {
		behaviour: "refused",
		args: { id: "intro", axis: "row", sizes: [{ index: 0, size: 40 }] },
	},
	table_set_cell_style: {
		behaviour: "refused",
		args: { id: "intro", row: 0, column: 0, fill: "#fff3cd" },
	},
	table_set_text_style: {
		behaviour: "refused",
		args: { id: "intro", row: 0, column: 0, match: "a", fontWeight: "bold" },
	},
	record_set_compartments: { behaviour: "refused", args: { id: "intro" } },
	er_entity_read: { behaviour: "refused", args: { id: "intro" } },
	er_entity_insert_columns: {
		behaviour: "refused",
		args: { id: "intro", columns: [{ name: "id" }] },
	},
	er_entity_delete_columns: {
		behaviour: "refused",
		args: { id: "intro", column: 0 },
	},
	er_entity_move_columns: {
		behaviour: "refused",
		args: { id: "intro", column: 0, to: 1 },
	},
	er_entity_set_texts: { behaviour: "refused", args: { id: "intro" } },
	er_entity_set_text_style: { behaviour: "refused", args: { id: "intro" } },
};

/**
 * The way in to a page document on screen, with what the usable tools ask of it and nothing
 * else: a tool reaching for more fails on a member that is not there.
 */
const handleControl = {
	isAvailable: () => true,
	getSelectedIds: () => ["intro"],
	selectObjects: (ids) => ({ selectedIds: ids, ignoredIds: [] }),
	getInteractionStatus: () => ({
		drag: null,
		isInertialScrolling: false,
		editingTextId: null,
		drawingShapeType: null,
		isDrawingPath: false,
		modal: null,
		isPreviewing: false,
		openCanvasId: null,
		isBusy: false,
	}),
} satisfies Partial<AiHandleControl> as unknown as AiHandleControl;

/** The arguments as a host's strict schema leaves them, failing the test on any it would refuse. */
const parseArgs = async (
	inputSchema: CanvasToolDescriptor["inputSchema"],
	args: CanvasToolArgs,
): Promise<CanvasToolArgs> => {
	expect(Object.keys(inputSchema)).toEqual(
		expect.arrayContaining(Object.keys(args)),
	);
	const parsedArgs: CanvasToolArgs = {};
	for (const [name, schema] of Object.entries(inputSchema)) {
		const parsed = await schema["~standard"].validate(args[name]);
		expect(parsed.issues, name).toBeUndefined();
		if ("value" in parsed && parsed.value !== undefined) {
			parsedArgs[name] = parsed.value;
		}
	}
	return parsedArgs;
};

/**
 * Calls a tool on a page document the caller has already edited once (the edit `undo` takes
 * back), as a host serving it would.
 *
 * @returns The answer, and whether the document is another than before the call
 */
const callOnPageDocument = async (
	{ inputSchema, toOp }: CanvasToolDescriptor,
	args: CanvasToolArgs,
): Promise<{ outcome: AiCanvasOpOutcome; hasEdited: boolean }> => {
	let doc = pageDocument();
	const docBridge = {
		getDoc: () => doc,
		replaceDoc: (nextDoc: CanvasDoc) => {
			doc = nextDoc;
		},
	};
	const history = createCanvasOpHistory();
	const applyDocOp = (op: Parameters<typeof applyCanvasOp>[0]) =>
		applyCanvasOp(
			op,
			docBridge,
			history,
			standardDocOps,
			standardCanvasToolSet,
		);
	applyDocOp({ kind: "setMeta", name: "Draft" });
	const docBefore = structuredClone(doc);

	const op = toOp(await parseArgs(inputSchema, args));
	const readOutcome = (): AiCanvasOpOutcome | Promise<AiCanvasOpOutcome> => {
		if (isAiDocOp(op)) {
			return applyDocOp(op);
		}
		return op.kind === "captureCanvas"
			? captureCanvasImage(
					op,
					() => expect.unreachable("a picture was asked for"),
					handleControl,
					doc,
				)
			: applyHandleOp(op, handleControl, doc);
	};
	const outcome = await readOutcome();
	return {
		outcome,
		hasEdited: JSON.stringify(doc) !== JSON.stringify(docBefore),
	};
};

/** What the answers that there is none of something say, and no other answer does. */
const NONE_ANSWER =
	/no box to measure|nothing to measure|no connector has|reaches no other object|sits in no group|^nothing styled/;

/** The sentence a tool refuses a page document with, by what it works on. */
const describeRefusal = (descriptor: CanvasToolDescriptor): string => {
	const objectTool = standardCanvasToolSet.objectTools.get(descriptor.name);
	if (objectTool !== undefined) {
		return `${descriptor.name} acts on ${objectTool.objectType} objects only, but "intro" is of type paragraph`;
	}
	if (descriptor.name === "capture_canvas") {
		return PAGE_PICTURE_REFUSAL;
	}
	return isCanvasHandleTool(descriptor)
		? "the document on screen is a page document, which has no coordinates: this tool works on a canvas only"
		: describeCanvasOnlyRefusal(descriptor.name);
};

describe("the tools on a page document", () => {
	it("are each in the table, and nothing else is", () => {
		expect(Object.keys(pageBehaviourByTool).sort()).toEqual(
			standardCanvasToolSet.descriptors.map(({ name }) => name).sort(),
		);
	});

	it.each(standardCanvasToolSet.descriptors)(
		"$name does what the table says",
		async (descriptor) => {
			const { behaviour, args } = pageBehaviourByTool[descriptor.name];

			const { outcome, hasEdited } = await callOnPageDocument(descriptor, args);

			if (behaviour === "refused") {
				expect(outcome).toEqual({
					ok: false,
					text: describeRefusal(descriptor),
				});
			} else {
				expect(outcome.ok, outcome.text).toBe(true);
				expect(NONE_ANSWER.test(outcome.text), outcome.text).toBe(
					behaviour === "empty",
				);
			}
			const writesDocument = !(
				descriptor.isReadOnly === true || isCanvasHandleTool(descriptor)
			);
			expect(hasEdited).toBe(behaviour === "usable" && writesDocument);
		},
	);
});
