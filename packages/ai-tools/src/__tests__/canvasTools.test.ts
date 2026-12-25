import { GEOMETRY_MAGNITUDE_MAX } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createCanvasToolDescriptors } from "../canvasTools";
import type { CanvasToolDescriptor } from "../canvasTools";
import type { AiCanvasCapabilities } from "../capabilities";

const capabilities: AiCanvasCapabilities = {
	creatableObjectTypes: ["rect", "ellipse", "diamond"],
	connectableObjectTypes: ["rect", "ellipse"],
};

const findDescriptor = (
	descriptors: readonly CanvasToolDescriptor[],
	name: string,
): CanvasToolDescriptor => {
	const found = descriptors.find((descriptor) => descriptor.name === name);
	expect(found, `tool ${name} should exist`).toBeDefined();
	return found as CanvasToolDescriptor;
};

describe("createCanvasToolDescriptors", () => {
	it("declares the whole canvas tool set, with unique names", () => {
		const names = createCanvasToolDescriptors(capabilities).map(
			(descriptor) => descriptor.name,
		);

		// The entire surface the AI sees. Drop one only on purpose
		expect(names).toEqual([
			"describe_canvas",
			"list_objects",
			"find_objects",
			"get_object",
			"get_object_bounds",
			"get_combined_bounds",
			"get_text",
			"get_z_order",
			"get_parent_group",
			"get_group_members",
			"get_connectors",
			"get_connected_objects",
			"list_types",
			"capture_canvas",
			"measure_text",
			"find_overlaps",
			"measure_connector_path",
			"measure_visual_bounds",
			"hit_test",
			"get_selection",
			"get_view",
			"get_interaction_status",
			"to_world",
			"to_client",
			"add_objects",
			"connect_many",
			"delete_objects",
			"set_positions",
			"translate_objects",
			"resize_objects",
			"set_height_mode",
			"set_rotation",
			"set_points_many",
			"reorder_objects",
			"set_style",
			"set_background",
			"set_document_view",
			"set_meta",
			"set_extra_props",
			"set_texts",
			"set_text_styles",
			"update_connectors",
			"align_objects",
			"distribute_objects",
			"layout_objects",
			"route_connectors",
			"group_objects",
			"dissolve_groups",
			"add_to_group",
			"remove_from_group",
			"select_objects",
			"center_view",
			"set_view",
			"fit_view",
			"undo",
		]);
		expect(new Set(names).size).toBe(names.length);
	});

	it("marks only the reading tools read-only", () => {
		const readOnlyNames = createCanvasToolDescriptors(capabilities)
			.filter((descriptor) => descriptor.isReadOnly)
			.map((descriptor) => descriptor.name);

		expect(readOnlyNames).toEqual([
			"describe_canvas",
			"list_objects",
			"find_objects",
			"get_object",
			"get_object_bounds",
			"get_combined_bounds",
			"get_text",
			"get_z_order",
			"get_parent_group",
			"get_group_members",
			"get_connectors",
			"get_connected_objects",
			"list_types",
			"capture_canvas",
			"measure_text",
			"find_overlaps",
			"measure_connector_path",
			"measure_visual_bounds",
			"hit_test",
			"get_selection",
			"get_view",
			"get_interaction_status",
			"to_world",
			"to_client",
		]);
	});

	it("turns every input schema into a JSON Schema, which is what the direct API route needs", () => {
		for (const descriptor of createCanvasToolDescriptors(capabilities)) {
			expect(() =>
				z.toJSONSchema(z.object(descriptor.inputSchema)),
			).not.toThrow();
		}

		const addObjectsJsonSchema = z.toJSONSchema(
			z.object(
				findDescriptor(createCanvasToolDescriptors(capabilities), "add_objects")
					.inputSchema,
			),
		);

		expect(addObjectsJsonSchema).toMatchObject({
			type: "object",
			required: ["objects"],
			properties: { objects: { items: { required: ["type", "x", "y"] } } },
		});
	});

	/** Whether add_objects, as declared for these capabilities, takes one object of this type */
	const takesObjectType = (
		toolCapabilities: AiCanvasCapabilities | null,
		type: string,
	): boolean =>
		z
			.object(
				findDescriptor(
					createCanvasToolDescriptors(toolCapabilities),
					"add_objects",
				).inputSchema,
			)
			.safeParse({ objects: [{ type, x: 0, y: 0 }] }).success;

	it("accepts only the shape types it was given as the add_objects type", () => {
		expect(takesObjectType(capabilities, "diamond")).toBe(true);
		expect(takesObjectType(capabilities, "unknown-shape")).toBe(false);
	});

	it("falls back to a free string when no type list arrived (docOps reports the mistake)", () => {
		expect(takesObjectType(null, "unknown-shape")).toBe(true);
	});

	it("sends connect_many to list_types for which types take an end, naming none itself", () => {
		const withTypes = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"connect_many",
		).description;
		const withoutTypes = findDescriptor(
			createCanvasToolDescriptors(null),
			"connect_many",
		).description;

		expect(withTypes).toContain("list_types");
		expect(withTypes).not.toContain("ellipse");
		expect(withTypes).toBe(withoutTypes);
	});

	it("takes any non-empty anchor id on every connector tool, leaving the check to docOps", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);
		const parse = (name: string, args: unknown) =>
			z.safeParse(z.object(findDescriptor(descriptors, name).inputSchema), args)
				.success;
		const anchors = { sourceAnchor: "col:1:left", targetAnchor: "col:0:right" };

		expect(
			parse("connect_many", {
				entries: [{ sourceId: "a", targetId: "b", ...anchors }],
			}),
		).toBe(true);
		expect(
			parse("update_connectors", { entries: [{ id: "c", ...anchors }] }),
		).toBe(true);
		expect(
			parse("connect_many", {
				entries: [{ sourceId: "a", targetId: "b", sourceAnchor: "" }],
			}),
		).toBe(false);
		expect(
			parse("update_connectors", { entries: [{ id: "c", targetAnchor: "" }] }),
		).toBe(false);
	});

	it("takes poly vertices and a rotation on an add_objects entry", () => {
		const addObjectsSchema = z.object(
			findDescriptor(createCanvasToolDescriptors(capabilities), "add_objects")
				.inputSchema,
		);
		const takesPolygon = (points: readonly { x: number; y: number }[]) =>
			addObjectsSchema.safeParse({
				objects: [{ type: "rect", x: 0, y: 0, points, rotation: 90 }],
			}).success;

		expect(
			takesPolygon([
				{ x: 0, y: 0 },
				{ x: 40, y: 0 },
				{ x: 20, y: 40 },
			]),
		).toBe(true);
		// One vertex is not a shape
		expect(takesPolygon([{ x: 0, y: 0 }])).toBe(false);
	});

	it("takes curve handles on add_objects' and set_points_many's vertices, and on no connector point", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);
		const parse = (name: string, args: unknown) =>
			z.safeParse(z.object(findDescriptor(descriptors, name).inputSchema), args)
				.success;
		const curved = [
			{ x: 0, y: 0, handleOut: { x: 30, y: 0 } },
			{ x: 100, y: 0, handleIn: { x: -30, y: 0 }, handleOut: { x: 0, y: 0 } },
		];

		expect(
			parse("add_objects", {
				objects: [{ type: "rect", x: 0, y: 0, points: curved }],
			}),
		).toBe(true);
		expect(
			parse("set_points_many", { entries: [{ id: "p", points: curved }] }),
		).toBe(true);
		// The handle is an offset of exactly x and y.
		expect(
			parse("set_points_many", {
				entries: [
					{
						id: "p",
						points: [
							{ x: 0, y: 0, handleOut: { x: 1, y: 1, z: 1 } },
							curved[1],
						],
					},
				],
			}),
		).toBe(false);
		expect(
			parse("connect_many", {
				entries: [{ sourceId: "a", targetId: "b", points: [curved[1]] }],
			}),
		).toBe(false);
		expect(
			parse("update_connectors", {
				entries: [{ id: "c", points: [curved[1]] }],
			}),
		).toBe(false);
	});

	it("lets one end of a connect_many entry be a bare coordinate (an id is not required)", () => {
		const result = z
			.object(
				findDescriptor(
					createCanvasToolDescriptors(capabilities),
					"connect_many",
				).inputSchema,
			)
			.safeParse({
				entries: [{ sourcePoint: { x: 10, y: 20 }, targetId: "rect-1" }],
			});

		expect(result.success).toBe(true);
	});

	it("takes one type or several on find_objects, and a whole rect to search inside", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		const { type, within } = findDescriptor(
			descriptors,
			"find_objects",
		).inputSchema;

		expect(z.safeParse(type, "rect").success).toBe(true);
		expect(z.safeParse(type, ["rect", "ellipse"]).success).toBe(true);
		// Every condition is optional: a filter setting none is list_objects
		expect(z.safeParse(type, undefined).success).toBe(true);
		expect(
			z.safeParse(within, { x: 0, y: 0, width: 400, height: 300 }).success,
		).toBe(true);
		expect(z.safeParse(within, { x: 0, y: 0 }).success).toBe(false);
	});

	it("sends describe_canvas on to the reading tools a large canvas needs", () => {
		const description = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"describe_canvas",
		).description;

		expect(description).toContain("cut off");
		expect(description).toContain("list_objects");
		expect(description).toContain("find_objects");
		expect(description).toContain("get_object");
	});

	it("accepts only the four placements on reorder_objects", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		const { placement } = findDescriptor(
			descriptors,
			"reorder_objects",
		).inputSchema;

		expect(z.safeParse(placement, "front").success).toBe(true);
		expect(z.safeParse(placement, "backward").success).toBe(true);
		expect(z.safeParse(placement, "top").success).toBe(false);
	});

	it("holds the set_view zoom to the range center_view takes", () => {
		const { zoom } = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"set_view",
		).inputSchema;

		expect(z.safeParse(zoom, 1).success).toBe(true);
		// SET_CAMERA itself clamps nothing, so the schema is where a broken
		// magnification is stopped
		expect(z.safeParse(zoom, 0.05).success).toBe(false);
		expect(z.safeParse(zoom, 20).success).toBe(false);
	});

	it("says that the screen tools see a canvas object's document alone while the user has it open", () => {
		const { description } = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"get_interaction_status",
		);
		expect(description).toContain("the canvas object the user has open");
		expect(description).toContain("see that object's document alone");
	});

	it("takes the hold on edits back for a page document", () => {
		const { description } = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"get_interaction_status",
		);
		expect(description).toContain("hold off on every edit until it ends");
		expect(description).toContain("A page document asks for no such wait");
	});

	it("says which end of a page reorder_objects calls the back", () => {
		const { description } = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"reorder_objects",
		);
		expect(description).toContain(
			'In a page document "back" is the top of the page and "front" its end.',
		);
	});

	it.each(["fit_view", "capture_canvas"])(
		"takes a target, ids or a world rect on %s",
		(toolName) => {
			const { target, ids, rect } = findDescriptor(
				createCanvasToolDescriptors(capabilities),
				toolName,
			).inputSchema;

			expect(z.safeParse(target, "all").success).toBe(true);
			// Every argument may be left out; which one is missing, or that two are
			// given, is checked where the operation is applied
			expect(z.safeParse(target, undefined).success).toBe(true);
			expect(z.safeParse(ids, ["a", "b"]).success).toBe(true);
			expect(z.safeParse(ids, undefined).success).toBe(true);
			expect(
				z.safeParse(rect, { x: 0, y: 0, width: 200, height: 120 }).success,
			).toBe(true);
		},
	);

	it("shares the region fields between capture_canvas and fit_view, and gives isolate to capture_canvas alone", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);
		const captureSchema = findDescriptor(
			descriptors,
			"capture_canvas",
		).inputSchema;
		const fitSchema = findDescriptor(descriptors, "fit_view").inputSchema;

		expect(Object.keys(fitSchema).sort()).toEqual(["ids", "rect", "target"]);
		for (const field of ["ids", "rect", "target"]) {
			expect(captureSchema[field]).toBe(fitSchema[field]);
		}
		expect(z.safeParse(captureSchema.isolate, true).success).toBe(true);
		expect(z.safeParse(captureSchema.isolate, undefined).success).toBe(true);
	});

	it("takes a point or a rect on hit_test", () => {
		const { point, rect } = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"hit_test",
		).inputSchema;

		expect(z.safeParse(point, { x: 120, y: 80 }).success).toBe(true);
		expect(
			z.safeParse(rect, { x: 0, y: 0, width: 200, height: 120 }).success,
		).toBe(true);
	});

	it("carries includeContained of find_overlaps through the schema into the operation", () => {
		const findOverlaps = findDescriptor(
			createCanvasToolDescriptors(capabilities),
			"find_overlaps",
		);
		const parsed = z.parse(z.object(findOverlaps.inputSchema), {
			includeContained: true,
		});

		expect(findOverlaps.toOp(parsed)).toEqual({
			kind: "findOverlaps",
			includeContained: true,
		});
	});
});

describe("CanvasToolDescriptor.toOp", () => {
	it("passes the arguments straight through as the operation", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		expect(
			findDescriptor(descriptors, "add_objects").toOp({
				objects: [{ type: "rect", x: 10, y: 20, fill: "#fff" }],
			}),
		).toEqual({
			kind: "addObjects",
			objects: [{ type: "rect", x: 10, y: 20, fill: "#fff" }],
		});
		expect(
			findDescriptor(descriptors, "reorder_objects").toOp({
				ids: ["rect-1"],
				placement: "back",
			}),
		).toEqual({ kind: "reorderObjects", ids: ["rect-1"], placement: "back" });
	});

	it("gathers the style arguments of set_style back into one style", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		expect(
			findDescriptor(descriptors, "set_style").toOp({
				ids: ["rect-1"],
				fill: "#000",
			}),
		).toEqual({ kind: "setStyle", ids: ["rect-1"], style: { fill: "#000" } });
	});

	it("carries the paint opacities into the style of set_style", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		expect(
			findDescriptor(descriptors, "set_style").toOp({
				ids: ["rect-1"],
				fillOpacity: 0.5,
				strokeOpacity: 0.25,
			}),
		).toEqual({
			kind: "setStyle",
			ids: ["rect-1"],
			style: { fillOpacity: 0.5, strokeOpacity: 0.25 },
		});
	});

	it("passes the region arguments of capture_canvas and fit_view straight through", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);
		const rect = { x: 0, y: 0, width: 200, height: 120 };

		expect(findDescriptor(descriptors, "capture_canvas").toOp({})).toEqual({
			kind: "captureCanvas",
		});
		expect(
			findDescriptor(descriptors, "capture_canvas").toOp({ ids: ["a"] }),
		).toEqual({ kind: "captureCanvas", ids: ["a"] });
		expect(
			findDescriptor(descriptors, "capture_canvas").toOp({ rect }),
		).toEqual({ kind: "captureCanvas", rect });
		expect(
			findDescriptor(descriptors, "capture_canvas").toOp({
				ids: ["a"],
				isolate: true,
			}),
		).toEqual({ kind: "captureCanvas", ids: ["a"], isolate: true });
		expect(
			findDescriptor(descriptors, "fit_view").toOp({ target: "selection" }),
		).toEqual({ kind: "fitView", target: "selection" });
		expect(
			findDescriptor(descriptors, "fit_view").toOp({ ids: ["a"] }),
		).toEqual({ kind: "fitView", ids: ["a"] });
	});

	it("carries the id of set_meta only when one is given, so leaving it out addresses the document", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		expect(
			findDescriptor(descriptors, "set_meta").toOp({ name: "Overview" }),
		).toEqual({ kind: "setMeta", name: "Overview" });
		expect(
			findDescriptor(descriptors, "set_meta").toOp({
				id: "rect-1",
				description: null,
			}),
		).toEqual({ kind: "setMeta", id: "rect-1", description: null });
	});

	it("carries the canvas a document-wide tool names, so the call reaches that canvas's document", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		expect(
			findDescriptor(descriptors, "set_background").toOp({
				color: "#eee",
				canvasId: "canvas-1",
			}),
		).toEqual({ kind: "setBackground", color: "#eee", canvasId: "canvas-1" });
		expect(
			findDescriptor(descriptors, "set_document_view").toOp({
				padding: 24,
				canvasId: "canvas-1",
			}),
		).toEqual({ kind: "setDocumentView", padding: 24, canvasId: "canvas-1" });
		expect(
			findDescriptor(descriptors, "set_meta").toOp({
				name: "Inner",
				canvasId: "canvas-1",
			}),
		).toEqual({ kind: "setMeta", name: "Inner", canvasId: "canvas-1" });
		expect(
			findDescriptor(descriptors, "get_combined_bounds").toOp({
				canvasId: "canvas-1",
			}),
		).toEqual({ kind: "getCombinedBounds", canvasId: "canvas-1" });
		expect(
			findDescriptor(descriptors, "layout_objects").toOp({
				canvasId: "canvas-1",
			}),
		).toEqual({ kind: "layoutObjects", canvasId: "canvas-1" });
		expect(
			findDescriptor(descriptors, "route_connectors").toOp({
				canvasId: "canvas-1",
			}),
		).toEqual({ kind: "routeConnectors", canvasId: "canvas-1" });
		expect(
			findDescriptor(descriptors, "connect_many").toOp({
				entries: [{ sourceId: "rect-2", targetId: "rect-3" }],
				canvasId: "canvas-1",
			}),
		).toEqual({
			kind: "connectMany",
			entries: [{ sourceId: "rect-2", targetId: "rect-3" }],
			canvasId: "canvas-1",
		});
		expect(
			findDescriptor(descriptors, "find_objects").toOp({
				inCanvas: "canvas-1",
			}),
		).toEqual({ kind: "findObjects", inCanvas: "canvas-1" });
	});

	it("carries the canvas add_objects adds inside, and a canvas's own doc", () => {
		const nestedDoc = { version: 1, root: [] };

		expect(
			findDescriptor(
				createCanvasToolDescriptors(capabilities),
				"add_objects",
			).toOp({
				objects: [
					{
						type: "canvas",
						x: 0,
						y: 0,
						width: 320,
						height: 200,
						doc: nestedDoc,
					},
				],
				parentCanvasId: "canvas-1",
			}),
		).toEqual({
			kind: "addObjects",
			objects: [
				{ type: "canvas", x: 0, y: 0, width: 320, height: 200, doc: nestedDoc },
			],
			parentCanvasId: "canvas-1",
		});
	});

	it("builds the argument-less operations from their kind alone", () => {
		const descriptors = createCanvasToolDescriptors(capabilities);

		expect(findDescriptor(descriptors, "describe_canvas").toOp({})).toEqual({
			kind: "describeCanvas",
		});
		expect(findDescriptor(descriptors, "undo").toOp({})).toEqual({
			kind: "undo",
		});
	});
});

describe("CanvasToolDescriptor.inputSchema", () => {
	const parseArgs = (name: string, args: unknown) =>
		z
			.object(
				findDescriptor(createCanvasToolDescriptors(capabilities), name)
					.inputSchema,
			)
			.safeParse(args);

	it("refuses the geometry a document stores when it is written on an add_objects entry", () => {
		// The tools place every type by its bounding box, so cx / cy / ry used to be
		// dropped in silence: four ellipses landed at the origin in the default size.
		// rx is missing from the rejected keys because the style set has one of its
		// own (a rect's corner radius), which is the worse half of the same trap
		const result = parseArgs("add_objects", {
			objects: [{ type: "ellipse", x: 0, y: 0, cx: 39, cy: 126, rx: 5, ry: 5 }],
		});

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]).toMatchObject({
			code: "unrecognized_keys",
			keys: ["cx", "cy", "ry"],
			path: ["objects", 0],
		});
	});

	// One unknown key per schema closed with .strict(). Losing any of them lets the
	// argument through in silence again, which is why every one is listed here
	const unknownKeyCases: readonly {
		tool: string;
		args: Record<string, unknown>;
		path: readonly (string | number)[];
	}[] = [
		{
			tool: "set_points_many",
			args: {
				entries: [
					{
						id: "poly-1",
						points: [
							{ x: 0, y: 0, z: 0 },
							{ x: 10, y: 10 },
						],
					},
				],
			},
			path: ["entries", 0, "points", 0],
		},
		{
			tool: "find_objects",
			args: { within: { x: 0, y: 0, width: 10, height: 10, right: 10 } },
			path: ["within"],
		},
		{
			tool: "connect_many",
			args: { entries: [{ sourceId: "a", targetId: "b", arrow: "end" }] },
			path: ["entries", 0],
		},
		{
			tool: "set_positions",
			args: { entries: [{ id: "a", x: 10, deltaY: 5 }] },
			path: ["entries", 0],
		},
		{
			tool: "resize_objects",
			args: { entries: [{ id: "a", width: 10, depth: 5 }] },
			path: ["entries", 0],
		},
		{
			tool: "set_points_many",
			args: {
				entries: [
					{
						id: "a",
						points: [
							{ x: 0, y: 0 },
							{ x: 10, y: 10 },
						],
						closed: true,
					},
				],
			},
			path: ["entries", 0],
		},
		{
			tool: "set_texts",
			args: { entries: [{ id: "a", text: "hello", slotName: "name" }] },
			path: ["entries", 0],
		},
		{
			tool: "set_text_styles",
			args: { entries: [{ id: "a", match: "hello", bold: true }] },
			path: ["entries", 0],
		},
		{
			tool: "update_connectors",
			args: { entries: [{ id: "c", curve: "arc" }] },
			path: ["entries", 0],
		},
		{
			tool: "capture_canvas",
			args: { rect: { x: 0, y: 0, width: 10, height: 10, right: 10 } },
			path: ["rect"],
		},
		{
			tool: "fit_view",
			args: { rect: { x: 0, y: 0, width: 10, height: 10, right: 10 } },
			path: ["rect"],
		},
	];

	it.each(unknownKeyCases)(
		"refuses an unknown key on $tool at $path",
		({ tool, args, path }) => {
			const result = parseArgs(tool, args);

			expect(result.success).toBe(false);
			expect(result.error?.issues[0]).toMatchObject({
				code: "unrecognized_keys",
				path,
			});
		},
	);

	it.each(["capture_canvas", "fit_view"])(
		"refuses an empty ids and, closed as a host closes it, an unknown key on %s",
		(toolName) => {
			const closedSchema = z
				.object(
					findDescriptor(createCanvasToolDescriptors(capabilities), toolName)
						.inputSchema,
				)
				.strict();

			expect(closedSchema.safeParse({ ids: [] }).success).toBe(false);
			expect(closedSchema.safeParse({ zoom: 2 }).success).toBe(false);
			expect(closedSchema.safeParse({}).success).toBe(true);
			expect(closedSchema.safeParse({ ids: ["a"] }).success).toBe(true);
		},
	);

	it.each([
		["set_style", { ids: ["a"], arrowScale: 1.5 }],
		[
			"connect_many",
			{ entries: [{ sourceId: "a", targetId: "b", arrowScale: 1.5 }] },
		],
		["update_connectors", { entries: [{ id: "c", arrowScale: 1.5 }] }],
	] as const)(
		"takes arrowScale on %s and keeps it in the op",
		(toolName, args) => {
			const descriptor = findDescriptor(
				createCanvasToolDescriptors(capabilities),
				toolName,
			);
			const parsed = parseArgs(toolName, args);

			expect(parsed.success).toBe(true);
			expect(JSON.stringify(descriptor.toOp(parsed.data as never))).toContain(
				'"arrowScale":1.5',
			);
		},
	);

	it.each([0.19, 4.01])(
		"refuses an arrowScale of %s, outside 0.2..4",
		(arrowScale) => {
			for (const [toolName, args] of [
				["set_style", { ids: ["a"], arrowScale }],
				[
					"connect_many",
					{ entries: [{ sourceId: "a", targetId: "b", arrowScale }] },
				],
				["update_connectors", { entries: [{ id: "c", arrowScale }] }],
			] as const) {
				expect(parseArgs(toolName, args).success, toolName).toBe(false);
			}
		},
	);

	it("still takes the arguments the closed schemas declare", () => {
		expect(
			parseArgs("add_objects", {
				objects: [
					{ type: "ellipse", x: 39, y: 126, width: 10, height: 10 },
					{ type: "rect", x: 0, y: 0, text: "box", fill: "#fff" },
				],
				groupNewObjects: true,
			}).success,
		).toBe(true);
		expect(
			parseArgs("connect_many", {
				entries: [
					{ sourceId: "a", targetId: "b", endArrow: "FilledTriangle" },
					{ sourceId: "b", targetPoint: { x: 10, y: 20 } },
				],
			}).success,
		).toBe(true);
		expect(
			parseArgs("connect_many", {
				entries: [
					{
						sourceId: "a",
						targetId: "b",
						label: "yes",
						labelPosition: 0.25,
						labelOffset: -12,
					},
				],
			}).success,
		).toBe(true);
		expect(
			parseArgs("set_text_styles", {
				entries: [
					{ id: "a", match: "hello", occurrence: 1, fontWeight: "bold" },
				],
			}).success,
		).toBe(true);
	});

	describe("the coordinate bound (GEOMETRY_MAGNITUDE_MAX) on arguments written into the document", () => {
		const MAX = GEOMETRY_MAGNITUDE_MAX;
		const PAST = GEOMETRY_MAGNITUDE_MAX + 1;
		const rectAt = (fields: Record<string, number>) => ({
			objects: [{ type: "rect", x: 0, y: 0, width: 40, height: 40, ...fields }],
		});
		// The schema checks the vertices of any type; which takes points is the ops'.
		const withVertex = (vertex: Record<string, unknown>) => ({
			objects: [
				{
					type: "rect",
					x: 0,
					y: 0,
					points: [{ x: 0, y: 0 }, vertex],
				},
			],
		});

		/** Each case: the tool, arguments past the bound, the path refused, the same arguments at the bound. */
		const cases: [string, unknown, (string | number)[], unknown][] = [
			[
				"add_objects",
				rectAt({ x: -PAST }),
				["objects", 0, "x"],
				rectAt({ x: -MAX }),
			],
			[
				"add_objects",
				rectAt({ y: PAST }),
				["objects", 0, "y"],
				rectAt({ y: MAX }),
			],
			[
				"add_objects",
				rectAt({ width: PAST }),
				["objects", 0, "width"],
				rectAt({ width: MAX }),
			],
			[
				"add_objects",
				rectAt({ height: PAST }),
				["objects", 0, "height"],
				rectAt({ height: MAX }),
			],
			[
				"add_objects",
				withVertex({ x: PAST, y: 0 }),
				["objects", 0, "points", 1, "x"],
				withVertex({ x: MAX, y: 0 }),
			],
			[
				"add_objects",
				withVertex({ x: 0, y: 0, handleIn: { x: 0, y: -PAST } }),
				["objects", 0, "points", 1, "handleIn", "y"],
				withVertex({ x: 0, y: 0, handleIn: { x: 0, y: -MAX } }),
			],
			[
				"set_positions",
				{ entries: [{ id: "a", x: PAST }] },
				["entries", 0, "x"],
				{ entries: [{ id: "a", x: MAX }] },
			],
			[
				"resize_objects",
				{ entries: [{ id: "a", width: PAST }] },
				["entries", 0, "width"],
				{ entries: [{ id: "a", width: MAX }] },
			],
			[
				"set_height_mode",
				{ ids: ["a"], mode: "fixed", height: PAST },
				["height"],
				{ ids: ["a"], mode: "fixed", height: MAX },
			],
			[
				"translate_objects",
				{ ids: ["a"], deltaX: -PAST, deltaY: 0 },
				["deltaX"],
				{ ids: ["a"], deltaX: -MAX, deltaY: 0 },
			],
			[
				"distribute_objects",
				{ ids: ["a", "b"], axis: "horizontal", spacing: PAST },
				["spacing"],
				{ ids: ["a", "b"], axis: "horizontal", spacing: MAX },
			],
			[
				"layout_objects",
				{ nodeSpacing: PAST },
				["nodeSpacing"],
				{ nodeSpacing: MAX },
			],
			[
				"layout_objects",
				{ rankSpacing: PAST },
				["rankSpacing"],
				{ rankSpacing: MAX },
			],
			[
				"connect_many",
				{
					entries: [
						{ sourceId: "a", targetId: "b", label: "go", labelOffset: PAST },
					],
				},
				["entries", 0, "labelOffset"],
				{
					entries: [
						{ sourceId: "a", targetId: "b", label: "go", labelOffset: MAX },
					],
				},
			],
			[
				"update_connectors",
				{ entries: [{ id: "c", points: [{ x: 0, y: -PAST }] }] },
				["entries", 0, "points", 0, "y"],
				{ entries: [{ id: "c", points: [{ x: 0, y: -MAX }] }] },
			],
			[
				"update_connectors",
				{ entries: [{ id: "c", targetPoint: { x: PAST, y: 0 } }] },
				["entries", 0, "targetPoint", "x"],
				{ entries: [{ id: "c", targetPoint: { x: MAX, y: 0 } }] },
			],
			[
				"set_points_many",
				{
					entries: [
						{
							id: "p",
							points: [
								{ x: 0, y: 0 },
								{ x: PAST, y: 0 },
							],
						},
					],
				},
				["entries", 0, "points", 1, "x"],
				{
					entries: [
						{
							id: "p",
							points: [
								{ x: 0, y: 0 },
								{ x: MAX, y: 0 },
							],
						},
					],
				},
			],
		];

		it.each(cases)(
			"%s refuses %j at the path named, and takes the bound itself",
			(name, pastArgs, path, atBoundArgs) => {
				const pastResult = parseArgs(name, pastArgs);
				const atBoundResult = parseArgs(name, atBoundArgs);

				expect(pastResult.success).toBe(false);
				expect(pastResult.error?.issues[0]).toMatchObject({ path });
				expect(atBoundResult.error?.issues).toBeUndefined();
			},
		);
	});

	it("refuses an add_objects width or height below 1, which would leave a zero-size shape", () => {
		const widthResult = parseArgs("add_objects", {
			objects: [{ type: "rect", x: 0, y: 0, width: 0, height: 40 }],
		});
		const heightResult = parseArgs("add_objects", {
			objects: [{ type: "rect", x: 0, y: 0, width: 40, height: 0.5 }],
		});

		expect(widthResult.success).toBe(false);
		expect(widthResult.error?.issues[0]).toMatchObject({
			path: ["objects", 0, "width"],
		});
		expect(heightResult.success).toBe(false);
		expect(heightResult.error?.issues[0]).toMatchObject({
			path: ["objects", 0, "height"],
		});
		expect(
			parseArgs("add_objects", {
				objects: [{ type: "rect", x: 0, y: 0, width: 1, height: 1 }],
			}).success,
		).toBe(true);
	});

	it("holds the connect_many labelPosition to 0..1", () => {
		const result = parseArgs("connect_many", {
			entries: [
				{ sourceId: "a", targetId: "b", label: "yes", labelPosition: 2 },
			],
		});

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]).toMatchObject({
			path: ["entries", 0, "labelPosition"],
		});
	});

	it("leaves extraProps open, the names being the type's own and checked downstream", () => {
		const result = parseArgs("add_objects", {
			objects: [
				{
					type: "rect",
					x: 0,
					y: 0,
					extraProps: { headerFill: "#eee", headerHeight: 24 },
				},
			],
		});

		expect(result.success).toBe(true);
		expect(result.data).toEqual({
			objects: [
				{
					type: "rect",
					x: 0,
					y: 0,
					extraProps: { headerFill: "#eee", headerHeight: 24 },
				},
			],
		});
	});

	it("takes a weight as a number as well as a word, both spellings of the ladder being real arguments", () => {
		for (const fontWeight of ["normal", "400", "500", "600", "700", "bold"]) {
			expect(
				parseArgs("add_objects", {
					objects: [{ type: "rect", x: 0, y: 0, fontWeight }],
				}).success,
				`add_objects should take fontWeight ${fontWeight}`,
			).toBe(true);
			expect(
				parseArgs("set_text_styles", {
					entries: [{ id: "a", match: "hi", fontWeight }],
				}).success,
				`set_text_styles should take fontWeight ${fontWeight}`,
			).toBe(true);
		}
	});

	it("takes a mark to set on a stretch of text, and null to take it off", () => {
		for (const mark of [
			{ link: "https://example.com" },
			{ highlight: "yellow" },
			{ code: true },
			{ link: null, highlight: null, code: null },
		]) {
			expect(
				parseArgs("set_text_styles", {
					entries: [{ id: "a", match: "hi", ...mark }],
				}).success,
				`set_text_styles should take ${JSON.stringify(mark)}`,
			).toBe(true);
		}
		expect(
			parseArgs("set_text_styles", {
				entries: [{ id: "a", match: "hi", code: false }],
			}).success,
		).toBe(false);
	});

	it("refuses a weight off the shipped ladder, numeric or not", () => {
		expect(
			parseArgs("add_objects", {
				objects: [{ type: "rect", x: 0, y: 0, fontWeight: "800" }],
			}).success,
		).toBe(false);
		expect(
			parseArgs("set_text_styles", {
				entries: [{ id: "a", match: "hi", fontWeight: "bolder" }],
			}).success,
		).toBe(false);
	});

	it("takes a label's background in set_style and add_objects alike", () => {
		expect(
			parseArgs("set_style", { ids: ["server-1"], labelFill: "auto" }).success,
		).toBe(true);
		expect(
			parseArgs("add_objects", {
				objects: [{ type: "rect", x: 0, y: 0, labelFill: "#ffffff" }],
			}).success,
		).toBe(true);
	});

	it("takes a paint opacity anywhere in 0..1 and refuses one outside it", () => {
		for (const fillOpacity of [0, 0.5, 1]) {
			expect(
				parseArgs("add_objects", {
					objects: [{ type: "rect", x: 0, y: 0, fillOpacity }],
				}).success,
				`add_objects should take fillOpacity ${fillOpacity}`,
			).toBe(true);
		}
		expect(
			parseArgs("set_style", { ids: ["rect-1"], fillOpacity: 1.5 }).success,
		).toBe(false);
		expect(
			parseArgs("set_style", { ids: ["rect-1"], strokeOpacity: -0.5 }).success,
		).toBe(false);
	});

	it("marks the closed entries additionalProperties: false, so the model reads the contract first", () => {
		const jsonSchema = z.toJSONSchema(
			z.object(
				findDescriptor(createCanvasToolDescriptors(capabilities), "add_objects")
					.inputSchema,
			),
		);

		expect(jsonSchema).toMatchObject({
			properties: { objects: { items: { additionalProperties: false } } },
		});
	});
});
