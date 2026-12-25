import { describe, expect, it } from "vitest";

import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { calcFullBoxTextRegion } from "../../rules/text/block/calcFullBoxTextRegion";
import { builtinObjectDocDefinitions } from "../builtin/builtinObjectDocDefinitions";
import { resolveDocDefinitions } from "../resolveDocDefinitions";

/** A caption-bearing type as a plugin would hand it in, with `extra` laid over it. */
const labelDefinition = ({
	features,
	...extra
}: Partial<Omit<ObjectDocDefinition, "features">> & {
	features?: Partial<ObjectFeatures>;
} = {}): ObjectDocDefinition => ({
	validateDoc: () => [],
	...extra,
	features: {
		type: "label-icon",
		geometry: "rect",
		text: "label",
		...features,
	},
});

const resolveWith = (definition: ObjectDocDefinition) =>
	resolveDocDefinitions({
		presetDefinitions: {},
		plugins: [{ id: "icons", objects: { "label-icon": definition } }],
	});

describe("resolveDocDefinitions: a label text type", () => {
	it("accepts one declaring no region of its own", () => {
		expect(resolveWith(labelDefinition()).get("label-icon")).toBeDefined();
	});

	it("accepts the undefined region createFrameObjectDoc writes when none is given", () => {
		expect(() =>
			resolveWith(labelDefinition({ textRegion: undefined })),
		).not.toThrow();
	});

	it("refuses a region of its own, the core placing the caption", () => {
		expect(() =>
			resolveWith(labelDefinition({ textRegion: calcFullBoxTextRegion })),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "label" has its caption placed on the canvas side (under the box by the core, calcLabelTextRegion, unless the UI definition places it); declare no textRegion',
		);
	});

	it("refuses a vertical basis, there being no verticalAlign to measure", () => {
		expect(() =>
			resolveWith(labelDefinition({ features: { textVerticalBasis: true } })),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "label" takes no verticalAlign, so textVerticalBasis has nothing to measure',
		);
	});

	it("refuses a geometry storing no width and height to place it under", () => {
		expect(() =>
			resolveWith(labelDefinition({ features: { geometry: "point" } })),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "label" needs geometry "rect", the caption being placed under a stored width and height (declares "point")',
		);
	});
});

describe("resolveDocDefinitions: an innerLabel text type", () => {
	const innerLabel = (
		extra: Parameters<typeof labelDefinition>[0] = {},
	): ObjectDocDefinition =>
		labelDefinition({
			...extra,
			features: { text: "innerLabel", ...extra.features },
		});

	it("accepts one declaring no region of its own", () => {
		expect(resolveWith(innerLabel()).get("label-icon")).toBeDefined();
	});

	it("refuses a region of its own, naming its own text type", () => {
		expect(() =>
			resolveWith(innerLabel({ textRegion: calcFullBoxTextRegion })),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "innerLabel" has its caption placed on the canvas side (by the UI definition\'s textSlot part kind); declare no textRegion',
		);
	});

	it("refuses a vertical basis and a geometry storing no width and height", () => {
		expect(() =>
			resolveWith(innerLabel({ features: { textVerticalBasis: true } })),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "innerLabel" takes no verticalAlign',
		);
		expect(() =>
			resolveWith(innerLabel({ features: { geometry: "point" } })),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "innerLabel" needs geometry "rect"',
		);
	});
});

describe("resolveDocDefinitions: a body text type", () => {
	it.each(["body", "source"] as const)(
		"refuses a %s type declaring no text region",
		(text) => {
			expect(() =>
				resolveWith(labelDefinition({ features: { text } })),
			).toThrow(
				`ObjectDocDefinition "label-icon": features.text "${text}" needs a textRegion, the body being laid out inside the box (calcFullBoxTextRegion for the whole of it)`,
			);
		},
	);

	it("accepts a slots type declaring none, its slots placed on its part kind", () => {
		expect(() =>
			resolveWith(labelDefinition({ features: { text: "slots" } })),
		).not.toThrow();
	});
});

describe("resolveDocDefinitions: a pathLabel text type", () => {
	/** The built-in connector's definition, with `extra` laid over it, handed in as the preset. */
	const resolveConnectorWith = (
		extra: Partial<ObjectDocDefinition> = {},
	): Map<string, ObjectDocDefinition> =>
		resolveDocDefinitions({
			presetDefinitions: {
				connector: { ...builtinObjectDocDefinitions.connector, ...extra },
			},
		});

	it("accepts the built-in connector", () => {
		expect(resolveConnectorWith().get("connector")).toBeDefined();
	});

	it("refuses a type other than the connector, whatever its geometry", () => {
		expect(() =>
			resolveWith(
				labelDefinition({ features: { text: "pathLabel", geometry: "poly" } }),
			),
		).toThrow(
			'ObjectDocDefinition "label-icon": features.text "pathLabel" is the connector\'s alone, its label being placed along the connector\'s routed path',
		);
	});

	it("refuses a region of its own, the label lying along the path", () => {
		expect(() =>
			resolveConnectorWith({ textRegion: calcFullBoxTextRegion }),
		).toThrow(
			'ObjectDocDefinition "connector": features.text "pathLabel" has its label placed along the routed path; declare no textRegion',
		);
	});

	it("refuses a vertical basis, the label being no single body", () => {
		expect(() =>
			resolveConnectorWith({
				features: {
					...builtinObjectDocDefinitions.connector.features,
					textVerticalBasis: true,
				},
			}),
		).toThrow(
			'ObjectDocDefinition "connector": textVerticalBasis needs a single body text (features.text)',
		);
	});
});

describe("resolveDocDefinitions: what only a built-in type may declare", () => {
	/** A type holding no text, with `features` laid over it. */
	const shapeDefinition = (
		features: Partial<ObjectFeatures>,
	): ObjectDocDefinition => ({
		validateDoc: () => [],
		features: { type: "column", geometry: "point", ...features },
	});

	it("refuses a plugin's type declaring children", () => {
		expect(() =>
			resolveDocDefinitions({
				plugins: [
					{
						id: "stacks",
						objects: { column: shapeDefinition({ children: true }) },
					},
				],
			}),
		).toThrow(
			'ObjectDocDefinition "column": a plugin\'s type cannot declare features.children, holding child objects being open to built-in types only',
		);
	});

	it('refuses a plugin\'s type declaring geometry "none"', () => {
		expect(() =>
			resolveDocDefinitions({
				plugins: [
					{
						id: "stacks",
						objects: { column: shapeDefinition({ geometry: "none" }) },
					},
				],
			}),
		).toThrow(
			'ObjectDocDefinition "column": a plugin\'s type cannot declare geometry "none", a type with no box of its own taking it from the children only a built-in type holds',
		);
	});

	it('refuses a plugin\'s type declaring text "paragraph"', () => {
		expect(() =>
			resolveDocDefinitions({
				plugins: [
					{
						id: "notes",
						objects: { memo: shapeDefinition({ text: "paragraph" }) },
					},
				],
			}),
		).toThrow(
			'ObjectDocDefinition "memo": a plugin\'s type cannot declare features.text "paragraph", the look of such a text being decided by the kind of the built-in paragraph',
		);
	});

	it.each(["children", "childIds"])(
		'refuses a plugin\'s type declaring "%s" in extraKeys',
		(childFieldName) => {
			expect(() =>
				resolveDocDefinitions({
					plugins: [
						{
							id: "stacks",
							objects: {
								column: {
									...shapeDefinition({}),
									extraKeys: ["caption", childFieldName],
								},
							},
						},
					],
				}),
			).toThrow(
				`ObjectDocDefinition "column": a plugin's type cannot declare "${childFieldName}" in extraKeys, the name the core keeps child objects under`,
			);
		},
	);

	it("refuses a plugin's type declaring nestedDoc", () => {
		expect(() =>
			resolveDocDefinitions({
				plugins: [
					{
						id: "stacks",
						objects: {
							column: shapeDefinition({ geometry: "rect", nestedDoc: true }),
						},
					},
				],
			}),
		).toThrow(
			'ObjectDocDefinition "column": a plugin\'s type cannot declare features.nestedDoc, holding a nested document being open to built-in types only',
		);
	});

	it('refuses a plugin\'s type declaring "doc" in extraKeys', () => {
		expect(() =>
			resolveDocDefinitions({
				plugins: [
					{
						id: "stacks",
						objects: {
							column: { ...shapeDefinition({}), extraKeys: ["doc"] },
						},
					},
				],
			}),
		).toThrow(
			'ObjectDocDefinition "column": a plugin\'s type cannot declare "doc" in extraKeys, the name the core keeps a nested document under',
		);
	});

	it("accepts the built-in canvas, which declares nestedDoc and doc", () => {
		const canvasDefinition = resolveDocDefinitions(undefined).get("canvas");

		expect(canvasDefinition?.features).toMatchObject({ nestedDoc: true });
		expect(canvasDefinition?.extraKeys).toContain("doc");
	});

	it("accepts the built-in page and paragraph, which declare children and a paragraph text", () => {
		const definitions = resolveDocDefinitions(undefined);

		expect(definitions.get("page")?.features).toMatchObject({
			geometry: "none",
			children: true,
		});
		expect(definitions.get("paragraph")?.features).toMatchObject({
			geometry: "none",
			text: "paragraph",
		});
	});

	it("accepts the built-in group, which declares all three", () => {
		const groupDefinition = resolveDocDefinitions(undefined).get("group");

		expect(groupDefinition?.features).toMatchObject({
			geometry: "none",
			children: true,
		});
		expect(groupDefinition?.extraKeys).toContain("children");
	});

	it("accepts both from presetDefinitions, which are not a plugin's", () => {
		const definitions = resolveDocDefinitions({
			presetDefinitions: {
				column: shapeDefinition({ children: true }),
				frame: shapeDefinition({ type: "frame", geometry: "none" }),
			},
		});

		expect([...definitions.keys()]).toEqual(["column", "frame"]);
	});
});

describe("resolveDocDefinitions: a type held as points", () => {
	/** A type holding no text, with `features` laid over it. */
	const pointsDefinition = (
		features: Partial<ObjectFeatures>,
	): ObjectDocDefinition => ({
		validateDoc: () => [],
		features: { type: "wave", geometry: "poly", ...features },
	});

	it("declares the polygon and the polyline poly, and the connector route", () => {
		const definitions = resolveDocDefinitions(undefined);

		expect(definitions.get("polygon")?.features.geometry).toBe("poly");
		expect(definitions.get("polyline")?.features.geometry).toBe("poly");
		expect(definitions.get("connector")?.features.geometry).toBe("route");
	});

	it.each(["poly", "route"] as const)(
		"refuses a plugin's type of geometry %s",
		(geometry) => {
			expect(() =>
				resolveDocDefinitions({
					plugins: [
						{
							id: "waves",
							objects: { wave: pointsDefinition({ geometry }) },
						},
					],
				}),
			).toThrow(
				`ObjectDocDefinition "wave": a plugin's type cannot declare geometry "${geometry}", a type held as points being mapped and validated by helpers only a built-in type has`,
			);
		},
	);

	it("accepts either from presetDefinitions, which are not a plugin's", () => {
		const definitions = resolveDocDefinitions({
			presetDefinitions: {
				wave: pointsDefinition({}),
				path: pointsDefinition({ type: "path", geometry: "route" }),
			},
		});

		expect([...definitions.keys()]).toEqual(["wave", "path"]);
	});
});
