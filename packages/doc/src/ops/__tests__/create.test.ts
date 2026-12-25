import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "./support/overArgumentLimit";
import { createFrameObjectFactory } from "../../definitions/factories/createFrameObjectFactory";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import {
	docOps,
	docWithUnknownObject,
	emptyDoc,
	expectValid,
	readObject,
	rootIds,
	twoRects,
	unknownObjectFields,
} from "./support/docFixtures";
import {
	badgeDefinition,
	cellGridDefinition,
	creatableCardDefinition,
	unturnedGridDefinition,
} from "./support/pluginFixtures";

describe("addObject", () => {
	it("assigns friendly sequential ids and keeps top-left coordinates", () => {
		const doc = emptyDoc();
		const first = docOps.addObject(doc, "rect", { x: 40, y: 40 });
		const second = docOps.addObject(doc, "rect", {
			x: 0,
			y: 0,
			width: 200,
			height: 100,
		});

		expect(first).toBe("rect-1");
		expect(second).toBe("rect-2");

		const rect = doc.root[0] as Record<string, unknown>;
		expect(rect.x).toBe(40);
		expect(rect.y).toBe(40);
	});

	it("uses the factory's default dimensions when width/height are omitted", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		// RECT_DOC_DEFAULTS (100x100) — the factory default, not the old docOps constant.
		const rect = doc.root[0] as Record<string, unknown>;
		expect(rect.width).toBe(100);
		expect(rect.height).toBe(100);
	});

	it("carries ObjectFactory style defaults (not a bare object)", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		const rect = doc.root[0] as Record<string, unknown>;
		expect(rect).toMatchObject({ fill: expect.any(String), fontSize: 16 });
		expectValid(doc);
	});

	it("propagates text only when provided", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "hello" });

		const rect = doc.root[0] as Record<string, unknown>;
		expect(rect.text).toBe("hello");
	});

	it("places a center-based ellipse from a top-left bounding box", () => {
		const doc = emptyDoc();
		// Top-left (320, 40) with a 160x100 box gives center (400, 90), rx 80, ry 50.
		const id = docOps.addObject(doc, "ellipse", {
			x: 320,
			y: 40,
			width: 160,
			height: 100,
		});

		expect(id).toBe("ellipse-1");
		const ellipse = doc.root[0] as Record<string, unknown>;
		expect(ellipse.cx).toBe(400);
		expect(ellipse.cy).toBe(90);
		expect(ellipse.rx).toBe(80);
		expect(ellipse.ry).toBe(50);
		expectValid(doc);
	});

	// A point-geometry type is placed by its center like every other shape, so this
	// call's top-left goes through the box measured from the content and back. What
	// the doc stores is that same corner, exactly.
	it("keeps the given top-left for a point-geometry type", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", {
			x: 100,
			y: 100,
			text: "Hello World",
		});

		expect(id).toBe("text-1");
		const text = doc.root[0] as Record<string, unknown>;
		expect(text.type).toBe("text");
		expect(text.x).toBe(100);
		expect(text.y).toBe(100);
		expectValid(doc);
	});

	it("keeps a fractional top-left exact for a point-geometry type", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "text", { x: 12.5, y: -7.25, text: "Hello World" });

		const text = doc.root[0] as Record<string, unknown>;
		expect(text.x).toBe(12.5);
		expect(text.y).toBe(-7.25);
	});

	it("keeps the given top-left for a rotated point-geometry type", () => {
		// The corner such a doc stores is the drawn one — turned by the object's own
		// rotation — so the angle has to reach the factory before it places the box.
		// Getting that wrong moves the shape by a fraction of its size, which no
		// unrotated case would show.
		const doc = emptyDoc();
		docOps.addObject(doc, "text", {
			x: 100,
			y: 100,
			rotation: 37,
			text: "Hello World",
		});

		const text = doc.root[0] as Record<string, unknown>;
		expect(text.rotation).toBe(37);
		expect(text.x).toBe(100);
		expect(text.y).toBe(100);
	});

	it("keeps box fields out of a point-geometry doc", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "text", { x: 0, y: 0, text: "sized by content" });

		const text = doc.root[0] as Record<string, unknown>;
		expect(text).not.toHaveProperty("width");
		expect(text).not.toHaveProperty("height");
	});

	it("throws DocOperationError when a point-geometry type is given a size", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "text", { x: 0, y: 0, width: 200 }),
		).toThrow(DocOperationError);
		expect(() =>
			docOps.addObject(doc, "text", { x: 0, y: 0, height: 40 }),
		).toThrow(DocOperationError);
		expect(doc.root).toHaveLength(0);
	});

	it("creates a text in the block layout with the width it wraps in", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", {
			x: 20,
			y: 30,
			width: 240,
			textLayout: "block",
			text: "body copy long enough to wrap",
		});

		const text = readObject(doc, id);
		expect(text.textLayout).toBe("block");
		expect(text.width).toBe(240);
		// The height stays measured from the wrapped lines, block layout or not.
		expect(text).not.toHaveProperty("height");
		expectValid(doc);
	});

	it("throws DocOperationError for a block text with no width to wrap in", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "text", { x: 0, y: 0, textLayout: "block" }),
		).toThrow(DocOperationError);
		expect(doc.root).toHaveLength(0);
	});

	it("still refuses a width for a text left in the label layout", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "text", { x: 0, y: 0, width: 200 }),
		).toThrow('object type "text" sizes itself from its content');
		expect(() =>
			docOps.addObject(doc, "text", {
				x: 0,
				y: 0,
				width: 200,
				textLayout: "label",
			}),
		).toThrow('object type "text" sizes itself from its content');
		// The block layout stores no height either, so that one stays refused too.
		expect(() =>
			docOps.addObject(doc, "text", {
				x: 0,
				y: 0,
				width: 200,
				height: 80,
				textLayout: "block",
			}),
		).toThrow('object type "text" sizes itself from its content');
		expect(doc.root).toHaveLength(0);
	});

	it("throws DocOperationError for a textLayout on a type that declares none", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "rect", { x: 0, y: 0, textLayout: "block" }),
		).toThrow('object type "rect" lays its text out one way only');
		expect(doc.root).toHaveLength(0);
	});

	it("refuses textLayout in extraProps, it being a parameter of the call", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "text", {
				x: 0,
				y: 0,
				extraProps: { textLayout: "block" },
			}),
		).toThrow('extraProps on "text" must not carry "textLayout"');
	});

	it("leaves the height out of the document when autoHeight is asked for", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "rect", {
			x: 0,
			y: 0,
			width: 200,
			autoHeight: true,
			text: "a label long enough to take several lines at this width",
		});

		const rect = readObject(doc, id);
		expect(rect).not.toHaveProperty("height");
		expect(rect.width).toBe(200);
		// The bounds are the derived ones, not a flat box.
		expect(docOps.getObjectBounds(doc, id)!.height).toBeGreaterThan(0);
		expectValid(doc);
	});

	it("writes the type's default height when autoHeight is omitted or false", () => {
		const doc = emptyDoc();
		const omitted = docOps.addObject(doc, "rect", { x: 0, y: 0 });
		const denied = docOps.addObject(doc, "rect", {
			x: 0,
			y: 200,
			autoHeight: false,
		});

		// RECT_DOC_DEFAULTS (100x100): omitting the mode keeps writing a height.
		expect(readObject(doc, omitted).height).toBe(100);
		expect(readObject(doc, denied).height).toBe(100);
	});

	it("throws DocOperationError for autoHeight on a type that cannot derive one", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "ellipse", { x: 0, y: 0, autoHeight: true }),
		).toThrow('object type "ellipse" does not support a text-derived height');
		expect(doc.root).toHaveLength(0);
	});

	it("throws DocOperationError for autoHeight alongside a height", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "rect", {
				x: 0,
				y: 0,
				height: 80,
				autoHeight: true,
			}),
		).toThrow(
			'object type "rect" cannot take autoHeight together with a height',
		);
		expect(doc.root).toHaveLength(0);
	});

	it("throws DocOperationError for an unknown type", () => {
		const doc = emptyDoc();
		expect(() => docOps.addObject(doc, "nope", { x: 0, y: 0 })).toThrow(
			DocOperationError,
		);
	});

	it("throws DocOperationError for a defined type without a factory", () => {
		const doc = emptyDoc();
		// group / connector / svg are defined but not programmatically creatable.
		expect(() => docOps.addObject(doc, "group", { x: 0, y: 0 })).toThrow(
			DocOperationError,
		);
	});
});

describe("addObject beside an object of a type this instance does not know", () => {
	it("leaves that object where it was and as it was written", () => {
		const doc = docWithUnknownObject();

		docOps.addObject(doc, "rect", { x: 0, y: 200 });

		expect(rootIds(doc)).toEqual([
			"rect-1",
			"hexagram-1",
			"rect-2",
			"connector-1",
			"connector-2",
			"rect-3",
		]);
		expect(doc.root[1]).toEqual(unknownObjectFields("hexagram-1"));
		expectValid(doc);
	});
});

describe("addObject with styling", () => {
	it("overrides the factory defaults and keeps the doc valid", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", {
			x: 0,
			y: 0,
			text: "step",
			fill: "#ffeeba",
			stroke: "#856404",
			strokeWidth: 3,
			fontColor: "#856404",
			fontSize: 20,
		});

		expect(readObject(doc, "rect-1")).toMatchObject({
			fill: "#ffeeba",
			stroke: "#856404",
			strokeWidth: 3,
			fontColor: "#856404",
			fontSize: 20,
		});
		expectValid(doc);
	});

	it("rounds the corners of a type that has the radius feature", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, rx: 8 });

		expect(readObject(doc, "rect-1")).toMatchObject({ rx: 8 });
		expectValid(doc);
	});

	// rx is a real style key, so it passes every schema; only the type's features say
	// an ellipse has no corners to round.
	it("refuses a corner radius on a type with no radius feature", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "ellipse", { x: 0, y: 0, rx: 8 }),
		).toThrow(/object type "ellipse" cannot be styled with "rx"/);
		expect(doc.root).toHaveLength(0);
	});

	it("refuses typography on a type that holds no text", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "polygon", { x: 0, y: 0, fontSize: 20 }),
		).toThrow(
			'object type "polygon" cannot be styled with "fontSize": the styling it takes is "fill", "fillOpacity", "stroke", "strokeWidth", "strokeDashType", "strokeOpacity"',
		);
		expect(doc.root).toHaveLength(0);
	});
});

describe("addObject with styling on a slots type", () => {
	const slotsOps = createDocOps({
		plugins: [
			{
				id: "slots-plugin",
				objects: {
					"slot-card": creatableCardDefinition,
					"cell-grid": {
						...cellGridDefinition,
						factory: createFrameObjectFactory({
							type: "cell-grid",
							width: 120,
							height: 60,
							cells: [["a"]],
						}),
					},
				},
			},
		],
	});

	it("writes the typography into every slot of a type keeping it per slot", () => {
		const doc = emptyDoc();
		slotsOps.addObject(doc, "slot-card", { x: 0, y: 0, fontSize: 18 });

		const card = readObject(doc, "slot-card-1");
		expect(card.text).toEqual({
			title: { text: "Title", fontSize: 18 },
			body: { text: "Body", fontSize: 18 },
		});
		expect(card).not.toHaveProperty("fontSize");
	});

	it("refuses typography on a type keeping its slots in a field of its own", () => {
		const doc = emptyDoc();

		expect(() =>
			slotsOps.addObject(doc, "cell-grid", { x: 0, y: 0, fontSize: 18 }),
		).toThrow(
			'object type "cell-grid" cannot be created with "fontSize": a new one has no text slot to hold it',
		);
		expect(doc.root).toHaveLength(0);
	});

	it("names every refused typography property at once", () => {
		const doc = emptyDoc();

		expect(() =>
			slotsOps.addObject(doc, "cell-grid", {
				x: 0,
				y: 0,
				fontSize: 18,
				fontWeight: "bold",
			}),
		).toThrow(
			'object type "cell-grid" cannot be created with "fontSize", "fontWeight": a new one has no text slot to hold them',
		);
		expect(doc.root).toHaveLength(0);
	});
});

describe("addObject with text", () => {
	// The factory would spread the text in as one more field, which the schema
	// rejects on a type holding none; setText refuses the same object already.
	it.each(["polygon", "polyline"])(
		"refuses text on %s, which holds none",
		(type) => {
			const doc = emptyDoc();

			expect(() =>
				docOps.addObject(doc, type, { x: 0, y: 0, text: "hi" }),
			).toThrow(
				`object type "${type}" holds no text of its own and takes no text`,
			);
			expect(doc.root).toHaveLength(0);
		},
	);

	it("refuses the whole batch when one entry carries text its type cannot hold", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObjects(doc, [
				{ type: "rect", x: 0, y: 0, text: "kept" },
				{ type: "polyline", x: 0, y: 0, text: "hi" },
			]),
		).toThrow(
			/^entries\[1\] \(polyline\): object type "polyline" holds no text/,
		);
		expect(doc.root).toHaveLength(0);
	});
});

// The canvas saves an object the way these tests expect it (TextSlotsMapper,
// FrameMapper, PolyMapper, TextMapper, TransformMapper), so a person's save that
// leaves a created object alone writes it back unchanged.
describe("addObject in the spelling the canvas saves", () => {
	it.each([
		["omitted", {}],
		["empty", { text: "" }],
	])(
		"writes no text for a body left %s, keeping the body's typography",
		(_label, textParams) => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", {
				x: 0,
				y: 0,
				fontSize: 20,
				...textParams,
			});
			docOps.addObject(doc, "text", { x: 0, y: 200, ...textParams });

			expect("text" in readObject(doc, "rect-1")).toBe(false);
			expect(readObject(doc, "rect-1").fontSize).toBe(20);
			expect("text" in readObject(doc, "text-1")).toBe(false);
			expectValid(doc);
		},
	);

	it("rounds a box's corner and extent, an ellipse's centre and radii, and a poly shape's vertices", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", {
			x: 10.123456,
			y: 20.000049,
			width: 100.333333,
			height: 50.666666,
		});
		docOps.addObject(doc, "ellipse", {
			x: 0.123456,
			y: 0,
			width: 33.333333,
			height: 20.000001,
		});
		docOps.addObject(doc, "polygon", {
			x: 0,
			y: 0,
			points: [
				{ x: 0.123456, y: 0 },
				{ x: 100, y: 0.000049 },
				{ x: 50.55556, y: 80 },
			],
		});

		expect(readObject(doc, "rect-1")).toMatchObject({
			x: 10.1235,
			y: 20,
			width: 100.3333,
			height: 50.6667,
		});
		expect(readObject(doc, "ellipse-1")).toMatchObject({
			cx: 16.7901,
			cy: 10,
			rx: 16.6667,
			ry: 10,
		});
		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 0.1235, y: 0 },
			{ x: 100, y: 0 },
			{ x: 50.5556, y: 80 },
		]);
		expectValid(doc);
	});

	it("rounds a point shape's corner and the width a block text wraps in", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "text", {
			x: 10.123456,
			y: 20.000049,
			text: "wrapped",
			textLayout: "block",
			width: 120.333333,
		});

		expect(readObject(doc, "text-1")).toMatchObject({
			x: 10.1235,
			y: 20,
			width: 120.3333,
		});
		expectValid(doc);
	});

	it.each([
		[12.34567, 12.346],
		[359.9999, undefined],
		[-0.0001, undefined],
	])(
		"stores rotation %s as %s, an angle rounding to a whole turn as none",
		(rotation, stored) => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 0, y: 0, rotation });

			expect(readObject(doc, "rect-1").rotation).toBe(stored);
			expect("rotation" in readObject(doc, "rect-1")).toBe(
				stored !== undefined,
			);
		},
	);
});

describe("addObject with arrowheads", () => {
	it("gives a polyline its arrowheads on the spot", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "polyline", {
			x: 0,
			y: 0,
			startArrow: "None",
			endArrow: "FilledTriangle",
		});

		expect(readObject(doc, id)).toMatchObject({
			startArrow: "None",
			endArrow: "FilledTriangle",
		});
		expectValid(doc);
	});

	it("refuses arrowheads on a type that has no arrow feature", () => {
		const doc = emptyDoc();
		expect(() =>
			docOps.addObject(doc, "rect", {
				x: 0,
				y: 0,
				endArrow: "FilledTriangle",
			}),
		).toThrow(/cannot be styled with "endArrow"/);

		expect(doc.root).toHaveLength(0);
	});

	it("refuses an arrowhead written through extraProps, now that it is a style", () => {
		const doc = emptyDoc();
		expect(() =>
			docOps.addObject(doc, "polyline", {
				x: 0,
				y: 0,
				extraProps: { endArrow: "FilledTriangle" },
			}),
		).toThrow(/must not carry "endArrow"/);
	});
});

describe("addObject with points", () => {
	it("takes the vertices verbatim and keeps the factory's style defaults", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polygon", {
			x: 0,
			y: 0,
			points: [
				{ x: 10, y: 20 },
				{ x: 110, y: 20 },
				{ x: 60, y: 80 },
			],
		});

		const polygon = readObject(doc, "polygon-1");
		expect(polygon.points).toEqual([
			{ x: 10, y: 20 },
			{ x: 110, y: 20 },
			{ x: 60, y: 80 },
		]);
		expect(polygon).toMatchObject({ fill: "transparent", strokeWidth: 2 });
		expectValid(doc);
	});

	it("ignores x/y/width/height, the vertices deciding where the shape sits", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polyline", {
			x: 900,
			y: 900,
			width: 10,
			height: 10,
			points: [
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			],
		});

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		expect(docOps.getCombinedBounds(doc, ["polyline-1"])).toEqual({
			x: 0,
			y: 0,
			width: 100,
			height: 0,
		});
		expectValid(doc);
	});

	it("takes a rotation alongside, applied after the factory's own defaults", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, rotation: -45 });

		expect(readObject(doc, "rect-1").rotation).toBe(315);
		expectValid(doc);
	});

	it("drops a rotation on a type never turned, as on a type without one", () => {
		const unturnedOps = createDocOps({
			plugins: [
				{
					id: "unturned",
					objects: { "unturned-grid": unturnedGridDefinition },
				},
			],
		});
		const doc = emptyDoc();

		unturnedOps.addObject(doc, "unturned-grid", { x: 40, y: 60, rotation: 30 });

		const grid = readObject(doc, "unturned-grid-1");
		expect(grid).not.toHaveProperty("rotation");
		expect(grid).toMatchObject({ x: 40, y: 60 });
	});

	it("refuses vertices on a type that is not built from them", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "rect", {
				x: 0,
				y: 0,
				points: [
					{ x: 0, y: 0 },
					{ x: 10, y: 10 },
				],
			}),
		).toThrow(/is not built from vertices/);
		expect(doc.root).toEqual([]);
	});

	it("refuses fewer vertices than the type can make a shape from", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "polyline", {
				x: 0,
				y: 0,
				points: [{ x: 0, y: 0 }],
			}),
		).toThrow(/at least 2 points/);
		// A polygon is closed, so its own validator asks for one more than a polyline.
		expect(() =>
			docOps.addObject(doc, "polygon", {
				x: 0,
				y: 0,
				points: [
					{ x: 0, y: 0 },
					{ x: 10, y: 10 },
				],
			}),
		).toThrow(/at least 3 points/);
		expect(doc.root).toEqual([]);
	});

	it("refuses a coordinate that is not finite", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "polyline", {
				x: 0,
				y: 0,
				points: [
					{ x: 0, y: 0 },
					{ x: Number.NaN, y: 10 },
				],
			}),
		).toThrow(/points\[1\] is not a finite coordinate pair/);
		expect(doc.root).toEqual([]);
	});
});

describe("addObject with a type's own extraProps", () => {
	const badgedDocOps = createDocOps({
		plugins: [{ id: "badged-plugin", objects: { badged: badgeDefinition } }],
	});

	it("writes a property no parameter covers onto the new object", () => {
		const doc = emptyDoc();
		const id = badgedDocOps.addObject(doc, "badged", {
			x: 10,
			y: 20,
			extraProps: { badge: "beta" },
		});

		expect(readObject(doc, id).badge).toBe("beta");
	});

	it("drops a prop given as undefined, the way an unfilled argument reads", () => {
		const doc = emptyDoc();
		const id = badgedDocOps.addObject(doc, "badged", {
			x: 0,
			y: 0,
			extraProps: { badge: undefined },
		});

		expect(readObject(doc, id)).not.toHaveProperty("badge");
	});

	it("refuses a value the type rejects, leaving the doc untouched", () => {
		const doc = emptyDoc();
		expect(() =>
			badgedDocOps.addObject(doc, "badged", {
				x: 0,
				y: 0,
				extraProps: { badge: "shiny" },
			}),
		).toThrow(DocOperationError);
		expect(doc.root).toHaveLength(0);
	});

	it("names the offending property in the error", () => {
		const doc = emptyDoc();
		expect(() =>
			badgedDocOps.addObject(doc, "badged", {
				x: 0,
				y: 0,
				extraProps: { badge: 42 },
			}),
		).toThrow(/badged\.badge/);
	});

	it("refuses a name the type does not declare, naming the ones it has", () => {
		const doc = emptyDoc();
		expect(() =>
			badgedDocOps.addObject(doc, "badged", {
				x: 0,
				y: 0,
				extraProps: { badgeKind: "new" },
			}),
		).toThrow(/must not carry "badgeKind".*own properties are "badge"/);
		expect(doc.root).toHaveLength(0);
	});

	it("refuses any prop on a type that declares none", () => {
		const doc = emptyDoc();
		expect(() =>
			docOps.addObject(doc, "polygon", {
				x: 0,
				y: 0,
				extraProps: { badge: "new" },
			}),
		).toThrow(/no properties of its own/);
	});

	it("has no creation path for a group's children at all", () => {
		// group declares `children` so the parser keeps a document's own, but the
		// list is structure: there is no factory to reach extraProps through, and
		// grouping is what builds one.
		const doc = emptyDoc();
		expect(() =>
			docOps.addObject(doc, "group", {
				x: 0,
				y: 0,
				extraProps: { children: [] },
			}),
		).toThrow(/cannot be created programmatically/);
	});

	it.each(["page", "paragraph"])(
		"has no creation path for a %s, which has no place on a canvas to be put at",
		(type) => {
			const doc = emptyDoc();
			expect(() => docOps.addObject(doc, type, { x: 0, y: 0 })).toThrow(
				`object type "${type}" cannot be created programmatically`,
			);
			expect(doc.root).toEqual([]);
		},
	);

	it("accepts the body placement a type declaring the basis carries, undeclared", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "ellipse", {
			x: 0,
			y: 0,
			extraProps: { textVerticalBasis: "frame" },
		});
		expect(readObject(doc, id).textVerticalBasis).toBe("frame");
		expectValid(doc);
	});

	it("refuses it on a type that does not declare the basis, saying why", () => {
		const doc = emptyDoc();
		expect(() =>
			docOps.addObject(doc, "rect", {
				x: 0,
				y: 0,
				extraProps: { textVerticalBasis: "frame" },
			}),
		).toThrow(/does not declare textVerticalBasis/);
	});

	it("refuses a name the call already takes as a parameter", () => {
		const doc = emptyDoc();
		expect(() =>
			badgedDocOps.addObject(doc, "badged", {
				x: 0,
				y: 0,
				extraProps: { width: 400 },
			}),
		).toThrow(/must not carry "width"/);
		expect(() =>
			badgedDocOps.addObject(doc, "badged", {
				x: 0,
				y: 0,
				extraProps: { id: "mine" },
			}),
		).toThrow(/must not carry "id"/);
	});

	it("reports which entry of a batch was refused", () => {
		const doc = emptyDoc();
		expect(() =>
			badgedDocOps.addObjects(doc, [
				{ type: "badged", x: 0, y: 0, extraProps: { badge: "new" } },
				{ type: "badged", x: 120, y: 0, extraProps: { badge: "shiny" } },
			]),
		).toThrow(/1/);
		expect(doc.root).toHaveLength(0);
	});
});

describe("addObjects", () => {
	it("adds every entry in the order given and returns their ids positionally", () => {
		const doc = emptyDoc();

		const ids = docOps.addObjects(doc, [
			{ type: "rect", x: 0, y: 0, width: 100, height: 100 },
			{ type: "ellipse", x: 320, y: 40, width: 160, height: 100 },
			{ type: "text", x: 10, y: 200, text: "note" },
		]);

		expect(ids).toEqual(["rect-1", "ellipse-1", "text-1"]);
		expect(rootIds(doc)).toEqual(ids);
		expect(readObject(doc, "rect-1")).toMatchObject({ x: 0, y: 0 });
		expect(readObject(doc, "ellipse-1")).toMatchObject({ cx: 400, cy: 90 });
		expect(readObject(doc, "text-1")).toMatchObject({ x: 10, y: 200 });
		expectValid(doc);
	});

	// Nothing is pushed until the whole batch is built, so the document cannot show the
	// objects already staged; the one allocator the batch shares is what keeps them apart.
	it("hands out ids that do not collide within one batch", () => {
		const doc = emptyDoc();

		expect(
			docOps.addObjects(doc, [
				{ type: "rect", x: 0, y: 0 },
				{ type: "rect", x: 200, y: 0 },
				{ type: "rect", x: 400, y: 0 },
				{ type: "ellipse", x: 0, y: 200 },
				{ type: "ellipse", x: 200, y: 200 },
			]),
		).toEqual(["rect-1", "rect-2", "rect-3", "ellipse-1", "ellipse-2"]);
		expect(new Set(rootIds(doc)).size).toBe(5);
		expectValid(doc);
	});

	it("carries on numbering from the ids the doc already holds", () => {
		const doc = twoRects();
		// Nested, so the scan has to recurse into a group to see it.
		docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(
			docOps.addObjects(doc, [
				{ type: "rect", x: 0, y: 300 },
				{ type: "rect", x: 200, y: 300 },
			]),
		).toEqual(["rect-3", "rect-4"]);
		expectValid(doc);
	});

	it("numbers alternating types apart, filling the holes the doc leaves, groups included", () => {
		const doc = emptyDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 0, y: 0 },
			{ type: "rect", x: 200, y: 0 },
			{ type: "rect", x: 400, y: 0 },
			{ type: "ellipse", x: 0, y: 200 },
			{ type: "ellipse", x: 200, y: 200 },
		]);
		docOps.groupObjects(doc, ["rect-3", "ellipse-2"]);
		docOps.deleteObjects(doc, ["rect-2"]);

		expect(
			docOps.addObjects(doc, [
				{ type: "rect", x: 0, y: 400 },
				{ type: "ellipse", x: 200, y: 400 },
				{ type: "rect", x: 400, y: 400 },
				{ type: "ellipse", x: 600, y: 400 },
			]),
		).toEqual(["rect-2", "ellipse-3", "rect-4", "ellipse-4"]);
		expectValid(doc);
	});

	it("leaves the doc untouched when one entry is bad", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.addObjects(doc, [
				{ type: "rect", x: 0, y: 300 },
				// A point-geometry type stores no box, so a size is refused.
				{ type: "text", x: 0, y: 400, width: 200 },
				{ type: "rect", x: 200, y: 300 },
			]),
		).toThrow(
			'entries[1] (text): object type "text" sizes itself from its content and takes no width/height — the document was left unchanged',
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("adds nothing when a later entry asks for styling its type cannot hold", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObjects(doc, [
				{ type: "rect", x: 0, y: 0 },
				{ type: "ellipse", x: 200, y: 0, rx: 5 },
			]),
		).toThrow(
			/entries\[1\] \(ellipse\): object type "ellipse" cannot be styled with "rx"/,
		);
		expect(doc.root).toHaveLength(0);
	});

	it("is a no-op returning no ids for an empty array", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(docOps.addObjects(doc, [])).toEqual([]);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("matches addObject for a single entry", () => {
		const singleDoc = emptyDoc();
		docOps.addObject(singleDoc, "rect", {
			x: 40,
			y: 40,
			width: 120,
			height: 60,
			text: "step",
			fill: "#ffeeba",
		});

		const batchDoc = emptyDoc();
		docOps.addObjects(batchDoc, [
			{
				type: "rect",
				x: 40,
				y: 40,
				width: 120,
				height: 60,
				text: "step",
				fill: "#ffeeba",
			},
		]);

		expect(JSON.stringify(batchDoc)).toBe(JSON.stringify(singleDoc));
	});
});

describe("addObject sizing a point-geometry type", () => {
	it("tells a block text it takes a width but no height, and any other text that it takes neither", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "text", {
				x: 0,
				y: 0,
				width: 200,
				height: 80,
				textLayout: "block",
			}),
		).toThrow(
			'object type "text" sizes itself from its content and takes no height, only a width',
		);
		expect(() =>
			docOps.addObject(doc, "text", { x: 0, y: 0, height: 80 }),
		).toThrow(
			'object type "text" sizes itself from its content and takes no width/height',
		);
		expect(doc.root).toHaveLength(0);
	});
});

describe("addObjects with many entries", () => {
	it("adds more objects than a call can take as arguments", () => {
		// A type with a lighter doc than a rect's, creation being most of the run time.
		const gridOps = createDocOps({
			plugins: [
				{
					id: "unturned",
					objects: { "unturned-grid": unturnedGridDefinition },
				},
			],
		});
		const doc = emptyDoc();
		const entry = { type: "unturned-grid", x: 0, y: 0 };

		const ids = gridOps.addObjects(
			doc,
			new Array<typeof entry>(OVER_ARGUMENT_LIMIT).fill(entry),
		);

		expect(ids).toHaveLength(OVER_ARGUMENT_LIMIT);
		expect(doc.root).toHaveLength(OVER_ARGUMENT_LIMIT);
		expect(doc.root[OVER_ARGUMENT_LIMIT - 1].id).toBe(
			`unturned-grid-${OVER_ARGUMENT_LIMIT}`,
		);
	}, 20_000);
});
