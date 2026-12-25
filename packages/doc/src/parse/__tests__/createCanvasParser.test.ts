import { describe, expect, it, vi } from "vitest";

import { builtinObjectDocDefinitions } from "../../definitions/builtin/builtinObjectDocDefinitions";
import { isLostOnSave } from "../../model/types/SemanticDiagnostic";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { OVER_ARGUMENT_LIMIT } from "../../ops/__tests__/support/overArgumentLimit";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import type { ObjectDocValidator } from "../../plugin/ObjectDocValidator";
import { calcFullBoxTextRegion } from "../../rules/text/block/calcFullBoxTextRegion";
import { presetDefinitionsWithColumn } from "../../rules/tree/__tests__/support/columnDefinition";
import type { CanvasParseResult } from "../createCanvasParser";
import { createCanvasParser } from "../createCanvasParser";

// createCanvasParser builds a dedicated (non-global) registry from a preset/plugin
// composition and runs the staged pipeline behind `parse` (JSON.parse → checkNestingDepth →
// migrateDoc → stripUnknownContent → checkStructure → per-type checks → checkSemantics → unknown-key
// removal → settleGroupTree). The first suite exercises the composition contract, the second the
// pipeline's wiring through the default parser (kind dispatch, ordering, the no-throw
// contract); the individual validation rules are covered by checkStructure.test.ts /
// checkSemantics.test.ts.

const rect = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	...over,
});
const text = (doc: unknown) => JSON.stringify(doc);
const parse = (text: string): CanvasParseResult =>
	createCanvasParser().parse(text);

const validDoc = (root: unknown[] = [rect("r1")]) => ({ version: 1, root });

// A minimal stand-in for a plugin object type (mirrors how plugin-container-shapes
// registers "container"), used instead of importing an actual plugin so this suite has
// no dependency beyond the schema layer.
const starFeatures = {
	type: "star",
	geometry: "rect",
	transform: true,
	connectable: true,
} as const;

const validateStarDoc: ObjectDocValidator = (obj, path) => {
	const errors: SemanticDiagnostic[] = [];
	if ("points" in obj && (typeof obj.points !== "number" || obj.points <= 0)) {
		errors.push({
			path: `${path}.points`,
			message: "must be a positive number",
			severity: "error",
		});
	}
	return errors;
};

const starDocDefinition: ObjectDocDefinition = {
	features: starFeatures,
	validateDoc: validateStarDoc,
};

// A plugin exposing the "star" type through its `objects` map (the structural
// subset createCanvasParser reads; no `@jiscribe/canvas` controllers-layer import).
const starPlugin = { id: "star-plugin", objects: { star: starDocDefinition } };

const star = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "star",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	points: 5,
	...over,
});

describe("createCanvasParser", () => {
	describe("without the plugin definition registered", () => {
		it("keeps the plugin-type object as it is and reports it as an ok warning", () => {
			const parser = createCanvasParser();
			const result = parser.parse(
				text({ version: 1, root: [rect("r1"), star("s1")] }),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root.map((o) => o.id)).toEqual(["r1", "s1"]);
				expect(result.doc.root[1]).toEqual(star("s1"));
				expect(result.warnings).toHaveLength(1);
				expect(result.warnings[0].message).toContain(
					'Object type "star" is not a type this build knows',
				);
			}
		});
	});

	describe("a document holding objects of types the parser does not know", () => {
		it("serializes back to the text it was parsed from, nesting and z-order included", () => {
			const doc = {
				version: 1,
				root: [
					star("s1"),
					rect("r1"),
					{
						id: "g1",
						type: "group",
						children: [rect("r2"), star("s2", { strokeDashType: "wavy" })],
					},
					{
						id: "c1",
						type: "connector",
						points: [],
						source: { owner: { id: "r1" }, anchor: { kind: "center" } },
						target: { owner: { id: "s2" }, anchor: { kind: "center" } },
					},
					star("s3"),
				],
			};
			const sourceText = JSON.stringify(doc, null, "\t");

			const result = createCanvasParser().parse(sourceText);

			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(JSON.stringify(result.doc, null, "\t")).toBe(sourceText);
				expect(result.warnings.map((warning) => warning.id)).toEqual([
					"s1",
					"s2",
					"s3",
				]);
			}
		});
	});

	describe("with the plugin definition registered (via plugins)", () => {
		const buildParser = () => createCanvasParser({ plugins: [starPlugin] });

		it("accepts the same doc that was rejected without the plugin", () => {
			const parser = buildParser();
			const result = parser.parse(text({ version: 1, root: [star("s1")] }));
			expect(result.kind).toBe("ok");
		});

		it("surfaces the plugin's own validateDoc diagnostics (invalid points)", () => {
			const parser = buildParser();
			const result = parser.parse(
				text({ version: 1, root: [star("s1", { points: -1 })] }),
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				expect(
					result.diagnostics.some((d) =>
						d.message.includes("must be a positive number"),
					),
				).toBe(true);
			}
		});

		it("treats the plugin type as a connectable endpoint (features-driven isConnectable)", () => {
			const parser = buildParser();
			const doc = {
				version: 1,
				root: [
					rect("r1"),
					star("s1"),
					{
						id: "c1",
						type: "connector",
						points: [],
						source: { owner: { id: "r1" }, anchor: { kind: "center" } },
						target: { owner: { id: "s1" }, anchor: { kind: "center" } },
					},
				],
			};
			expect(parser.parse(text(doc)).kind).toBe("ok");
		});
	});

	describe("preset filter + plugin: replacing a built-in type", () => {
		it("lets a plugin override a built-in type once the preset entry is filtered out", () => {
			const strictRectDefinition: ObjectDocDefinition = {
				features: builtinObjectDocDefinitions.rect.features,
				textRegion: builtinObjectDocDefinitions.rect.textRegion,
				validateDoc: (_obj, path) => [
					{
						path,
						message: "rect is disabled by this parser configuration",
						severity: "error",
					},
				],
			};
			const { rect: _omitted, ...presetsWithoutRect } =
				builtinObjectDocDefinitions;
			const parser = createCanvasParser({
				presetDefinitions: presetsWithoutRect,
				plugins: [
					{ id: "strict-rect-plugin", objects: { rect: strictRectDefinition } },
				],
			});
			const result = parser.parse(text({ version: 1, root: [rect("r1")] }));
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				expect(
					result.diagnostics.some((d) =>
						d.message.includes("disabled by this parser configuration"),
					),
				).toBe(true);
			}
		});
	});

	describe("duplicate type detection (throws at construction time)", () => {
		it("throws when a plugin duplicates a preset type", () => {
			expect(() =>
				createCanvasParser({
					plugins: [
						{
							id: "rect-plugin",
							objects: { rect: builtinObjectDocDefinitions.rect },
						},
					],
				}),
			).toThrow(/rect-plugin/);
		});

		it("does not throw for a valid non-overlapping composition", () => {
			expect(() => createCanvasParser({ plugins: [starPlugin] })).not.toThrow();
		});
	});

	describe("plugins", () => {
		const moonDocDefinition: ObjectDocDefinition = {
			features: { ...starFeatures, type: "moon" },
			validateDoc: () => [],
		};
		const moonPlugin = {
			id: "moon-plugin",
			objects: { moon: moonDocDefinition },
		};

		it("accepts a doc using a plugin-supplied type", () => {
			const parser = createCanvasParser({ plugins: [moonPlugin] });
			const result = parser.parse(
				text({ version: 1, root: [{ ...star("m1"), type: "moon" }] }),
			);
			expect(result.kind).toBe("ok");
		});

		it("merges presetDefinitions and multiple plugins together", () => {
			const parser = createCanvasParser({
				plugins: [starPlugin, moonPlugin],
			});
			const doc = {
				version: 1,
				root: [rect("r1"), star("s1"), { ...star("m1"), type: "moon" }],
			};
			expect(parser.parse(text(doc)).kind).toBe("ok");
		});

		it("throws (with both plugin ids) when two plugins duplicate a type", () => {
			expect(() =>
				createCanvasParser({
					plugins: [
						{ id: "plugin-a", objects: { star: starDocDefinition } },
						{ id: "plugin-b", objects: { star: starDocDefinition } },
					],
				}),
			).toThrow(/plugin-a.*plugin-b|plugin-b.*plugin-a/);
		});
	});

	// Omitting config falls back to every built-in type and nothing else, which is what
	// a host that ships no plugin gets.
	describe("default configuration (config omitted)", () => {
		it("accepts a doc built from built-in types only", () => {
			const doc = { version: 1, root: [rect("r1")] };
			const result = createCanvasParser().parse(text(doc));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc).toEqual(doc);
			}
		});

		it("keeps a type no built-in supplies and reports it as an ok warning", () => {
			const doc = { version: 1, root: [{ id: "x", type: "rectangle" }] };
			const result = createCanvasParser().parse(text(doc));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root).toEqual(doc.root);
				expect(result.warnings).toHaveLength(1);
			}
		});

		it("still runs the semantic rules (duplicate id)", () => {
			const doc = { version: 1, root: [rect("dup"), rect("dup")] };
			const result = createCanvasParser().parse(text(doc));
			expect(result.kind).toBe("semantic-error");
		});
	});
});

describe("parse: the staged pipeline", () => {
	describe("result kind dispatch", () => {
		it("returns ok for a valid doc, with doc matching the input", () => {
			const doc = validDoc([rect("r1"), rect("r2")]);
			const result = parse(text(doc));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc).toEqual(doc);
			}
		});

		it("passes an ok doc through untouched, preserving metadata such as $schema", () => {
			const doc = { $schema: "https://example/s.json", ...validDoc() };
			const result = parse(text(doc));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc).toEqual(doc);
			}
		});

		it("keeps the document's own meta, host keys included, without a warning", () => {
			const doc = {
				...validDoc(),
				meta: { name: "Overview", description: "a\nb", owner: "x" },
			};
			const result = parse(text(doc));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc).toEqual(doc);
				expect(result.warnings).toEqual([]);
			}
		});

		it("returns structure-error for a document meta that is not an object", () => {
			const result = parse(text({ ...validDoc(), meta: "Overview" }));
			expect(result.kind).toBe("structure-error");
		});

		it("returns syntax-error (with a message) for broken JSON", () => {
			const result = parse("{ not valid json");
			expect(result.kind).toBe("syntax-error");
			if (result.kind === "syntax-error") {
				expect(result.message.length).toBeGreaterThan(0);
			}
		});

		it("returns structure-error for a structural error (missing required fields)", () => {
			const result = parse(text(validDoc([{ id: "x", type: "rect" }])));
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				expect(result.diagnostics.length).toBeGreaterThan(0);
			}
		});

		it("returns ok with warnings for an unknown type (the object is kept as it is)", () => {
			const unknownObject = {
				id: "u",
				type: "rectangle",
				strokeDashType: "wavy",
				children: [{ id: "inner", type: "nope" }],
			};
			const result = parse(text(validDoc([rect("r1"), unknownObject])));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root.map((o) => o.id)).toEqual(["r1", "u"]);
				// Nothing inside it is ours: not even an unknown enum value is stripped.
				expect(result.doc.root[1]).toEqual(unknownObject);
				expect(result.warnings).toHaveLength(1);
				expect(result.warnings[0].message).toBe(
					'Object type "rectangle" is not a type this build knows: the object is kept as it is but not drawn.',
				);
			}
		});

		it("tells the warnings a save loses content for from the one about an object it keeps", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1", { zzUnknown: 1, strokeDashType: "wavy" }),
						{ id: "u", type: "rectangle" },
						{ type: "rectangle" },
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(
					result.warnings
						.filter(isLostOnSave)
						.map((warning) => warning.path)
						.sort(),
				).toEqual([
					"root[0].strokeDashType",
					"root[0].zzUnknown",
					"root[2].type",
				]);
				expect(
					result.warnings
						.filter((warning) => !isLostOnSave(warning))
						.map((warning) => warning.path),
				).toEqual(["root[1].type"]);
			}
		});

		it("drops an unknown-type object that has no id, which nothing could keep in place", () => {
			const result = parse(
				text(validDoc([rect("r1"), { type: "rectangle", x: 0 }])),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root.map((o) => o.id)).toEqual(["r1"]);
				expect(result.warnings[0].message).toContain("will be dropped on save");
			}
		});

		it("accepts a connector attached to an unknown-type object or to what it holds", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						{ id: "u1", type: "hexagram", children: [{ id: "u1-inner" }] },
						{
							id: "c1",
							type: "connector",
							points: [],
							source: { owner: { id: "r1" }, anchor: { kind: "center" } },
							target: { owner: { id: "u1" }, anchor: { kind: "center" } },
						},
						{
							id: "c2",
							type: "connector",
							points: [],
							source: { owner: { id: "r1" }, anchor: { kind: "center" } },
							target: {
								owner: { id: "u1-inner" },
								anchor: { kind: "center" },
							},
						},
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root.map((o) => o.id)).toEqual([
					"r1",
					"u1",
					"c1",
					"c2",
				]);
			}
		});

		it("still rejects an id an unknown-type object shares with another object", () => {
			const result = parse(
				text(validDoc([rect("dup"), { id: "dup", type: "hexagram" }])),
			);
			expect(result.kind).toBe("semantic-error");
		});

		it("returns ok with warnings for an unknown enum value (the field is stripped)", () => {
			const result = parse(
				text(validDoc([rect("r1", { strokeDashType: "wavy" })])),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect("strokeDashType" in result.doc.root[0]).toBe(false);
				expect(result.warnings).toHaveLength(1);
				expect(result.warnings[0].path).toBe("root[0].strokeDashType");
			}
		});

		it("returns ok with warnings for an unknown anchor kind (the connector is stripped)", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						{
							id: "c1",
							type: "connector",
							points: [],
							source: { owner: { id: "r1" }, anchor: { kind: "magnetic" } },
							target: { anchor: { kind: "free", point: { x: 5, y: 5 } } },
						},
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root.map((o) => o.id)).toEqual(["r1"]);
				expect(result.warnings[0].message).toContain(
					'Unknown anchor kind "magnetic"',
				);
			}
		});

		it("keeps every entry when all of them have an unknown type", () => {
			const result = parse(text(validDoc([{ id: "u1", type: "hexagram" }])));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root).toEqual([{ id: "u1", type: "hexagram" }]);
				expect(result.warnings).toHaveLength(1);
			}
		});

		it("returns semantic-error when structure is OK but semantics fail (duplicate id)", () => {
			const result = parse(text(validDoc([rect("dup"), rect("dup")])));
			expect(result.kind).toBe("semantic-error");
			if (result.kind === "semantic-error") {
				expect(
					result.diagnostics.some((d) => d.message.includes("duplicated")),
				).toBe(true);
			}
		});

		it("reads connectability from the registry's features (a group is not connectable)", () => {
			const doc = validDoc([
				rect("a"),
				{ id: "g", type: "group", children: [rect("gc")] },
				{
					id: "c",
					type: "connector",
					points: [],
					source: {
						owner: { id: "a" },
						anchor: { kind: "center" },
					},
					target: {
						owner: { id: "g" },
						anchor: { kind: "center" },
					},
				},
			]);
			const result = parse(text(doc));
			expect(result.kind).toBe("semantic-error");
			if (result.kind === "semantic-error") {
				expect(
					result.diagnostics.some((d) => d.message.includes("not connectable")),
				).toBe(true);
			}
		});
	});

	describe("unknown properties on a known type", () => {
		it("reads the document, warns, and takes the property out of ok.doc", () => {
			const result = parse(text(validDoc([rect("r1", { zzUnknown: 1 })])));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[0]).toEqual(rect("r1"));
				expect(result.warnings).toEqual([
					{
						path: "root[0].zzUnknown",
						message:
							'Unknown property "zzUnknown" on a "rect": it was ignored and will be dropped on save.',
						severity: "warning",
						id: "r1",
						unknownKeyPath: ["zzUnknown"],
					},
				]);
			}
		});

		it.each(["a.b", "x[0]", "", "constructor"])(
			"removes a property named %j, which no path string could be read back into",
			(name) => {
				const result = parse(text(validDoc([rect("r1", { [name]: 1 })])));
				expect(result.kind).toBe("ok");
				if (result.kind === "ok") {
					expect(Object.keys(result.doc.root[0])).not.toContain(name);
					expect(result.warnings).toHaveLength(1);
				}
			},
		);

		it("reaches a group's children", () => {
			const result = parse(
				text(
					validDoc([
						{
							id: "g",
							type: "group",
							children: [rect("gc", { zzUnknown: 1 }), rect("gd")],
						},
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				const group = result.doc.root[0] as unknown as {
					children: Record<string, unknown>[];
				};
				expect(group.children[0]).toEqual(rect("gc"));
				expect(result.warnings[0].path).toBe("root[0].children[0].zzUnknown");
			}
		});

		it("leaves an opaque object's own fields alone", () => {
			const opaque = { id: "u", type: "hexagram", zzUnknown: 1 };
			const result = parse(text(validDoc([opaque])));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[0]).toEqual(opaque);
			}
		});

		it("lists the strip's warnings first, then the validators'", () => {
			const result = parse(
				text(validDoc([rect("r1", { strokeDashType: "wavy", zzUnknown: 1 })])),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.warnings.map((warning) => warning.path)).toEqual([
					"root[0].strokeDashType",
					"root[0].zzUnknown",
				]);
			}
		});

		it("reports structure-error, warning-free, when an error sits beside it", () => {
			const result = parse(
				text(validDoc([{ id: "r1", type: "rect", zzUnknown: 1 }])),
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				expect(
					result.diagnostics.every(
						(diagnostic) => diagnostic.severity === "error",
					),
				).toBe(true);
			}
		});
	});

	describe("unknown properties inside what a doc nests", () => {
		// A type whose text is named slots, as the uml record's is: no built-in type
		// holds one, so the parser is composed with a plugin providing it.
		const slottedPlugin = {
			id: "slotted-plugin",
			objects: {
				slotted: {
					features: {
						type: "slotted",
						geometry: "rect",
						transform: true,
						text: "slots",
					},
					validateDoc: () => [],
				} satisfies ObjectDocDefinition,
			},
		};

		const connector = (over: Record<string, unknown> = {}) => ({
			id: "c1",
			type: "connector",
			source: { owner: { id: "r1" }, anchor: { kind: "center" } },
			target: { anchor: { kind: "free", point: { x: 5, y: 5 } } },
			...over,
		});

		it("takes a run's unknown property out of ok.doc, leaving the body as it was", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1", { text: [{ text: "a", fontWeight: "bold", zz: 1 }] }),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[0]).toEqual(
					rect("r1", { text: [{ text: "a", fontWeight: "bold" }] }),
				);
				expect(result.warnings).toEqual([
					{
						path: "root[0].text[0].zz",
						message:
							'Unknown property "zz" in "text[0]" of a "rect": it was ignored and will be dropped on save.',
						severity: "warning",
						id: "r1",
						unknownKeyPath: ["text", 0, "zz"],
					},
				]);
			}
		});

		it("takes a slot's and its rows' unknown properties out of ok.doc", () => {
			const slotted = (slots: unknown) => ({
				id: "s1",
				type: "slotted",
				x: 0,
				y: 0,
				width: 10,
				height: 10,
				text: slots,
			});
			const result = createCanvasParser({ plugins: [slottedPlugin] }).parse(
				text(
					validDoc([
						slotted({
							name: { text: "a", textAlign: "center", zz: 1 },
							rows: { text: [[{ text: "b", zz: 2 }]] },
						}),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[0]).toEqual(
					slotted({
						name: { text: "a", textAlign: "center" },
						rows: { text: [[{ text: "b" }]] },
					}),
				);
				expect(
					result.warnings.map((warning) => warning.unknownKeyPath),
				).toEqual([
					["text", "name", "zz"],
					["text", "rows", "text", 0, 0, "zz"],
				]);
			}
		});

		it("takes an endpoint's, an anchor's and a point's unknown properties out of ok.doc", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						connector({
							source: {
								owner: { id: "r1", zz: 1 },
								anchor: { kind: "center" },
							},
							target: {
								anchor: { kind: "free", point: { x: 5, y: 5, zz: 3 }, zz: 2 },
							},
						}),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[1]).toEqual(connector());
				expect(result.warnings.map((warning) => warning.path)).toEqual([
					"root[1].source.owner.zz",
					"root[1].target.anchor.zz",
					"root[1].target.anchor.point.zz",
				]);
			}
		});

		it("takes a label's unknown property out of ok.doc, keeping the label", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						connector({ label: { text: "yes", position: 0.25, zz: 1 } }),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[1]).toEqual(
					connector({ label: { text: "yes", position: 0.25 } }),
				);
				expect(
					result.warnings.map((warning) => warning.unknownKeyPath),
				).toEqual([["label", "zz"]]);
			}
		});

		it("takes the unknown properties of a label's runs and a label's verticalAlign out of ok.doc", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						connector({
							label: {
								text: [
									{ text: "ye", fontWeight: "bold", zz: 1 },
									{ text: "s" },
								],
								verticalAlign: "top",
							},
						}),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[1]).toEqual(
					connector({
						label: {
							text: [{ text: "ye", fontWeight: "bold" }, { text: "s" }],
						},
					}),
				);
				expect(
					result.warnings.map((warning) => warning.unknownKeyPath),
				).toEqual([
					["label", "verticalAlign"],
					["label", "text", 0, "zz"],
				]);
			}
		});

		it("takes a waypoint's unknown property out of ok.doc, keeping its coordinates", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						connector({
							points: [
								{ x: 1, y: 1 },
								{ x: 2, y: 2, zz: 1 },
							],
						}),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[1]).toEqual(
					connector({
						points: [
							{ x: 1, y: 1 },
							{ x: 2, y: 2 },
						],
					}),
				);
				expect(
					result.warnings.map((warning) => warning.unknownKeyPath),
				).toEqual([["points", 1, "zz"]]);
			}
		});
	});

	// The migration runs before everything else, so a form the format once wrote
	// reaches the validators in its current form: validateTextFields rejects both of
	// these outright, and the document still opens.
	describe("a field written in a form the format no longer uses", () => {
		// A source body, as the markdown card's is: no built-in type holds one.
		const markdownPlugin = {
			id: "markdown-plugin",
			objects: {
				markdown: {
					features: {
						type: "markdown",
						geometry: "rect",
						transform: true,
						text: "source",
					},
					validateDoc: () => [],
					textRegion: calcFullBoxTextRegion,
				} satisfies ObjectDocDefinition,
			},
		};

		const card = { ...rect("m1"), type: "markdown" };

		it("reads a source body written as styled runs as its plain text", () => {
			const result = createCanvasParser({ plugins: [markdownPlugin] }).parse(
				text(
					validDoc([
						{
							...card,
							text: [{ text: "a" }, { text: "b", fontWeight: "bold" }],
						},
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[0]).toEqual({ ...card, text: "ab" });
				expect(result.warnings).toEqual([
					{
						path: "root[0].text",
						message:
							'text was written as styled runs, which a "markdown" body does not take: it is read as the plain text and rewritten so on save.',
						severity: "warning",
						id: "m1",
					},
				]);
			}
		});

		it("lists what migrate rewrote before the strip's and the validators' warnings", () => {
			const result = createCanvasParser({ plugins: [markdownPlugin] }).parse(
				text(
					validDoc([
						{
							...card,
							text: [{ text: "a" }],
							strokeDashType: "wavy",
							zzUnknown: 1,
						},
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.warnings.map((warning) => warning.path)).toEqual([
					"root[0].text",
					"root[0].strokeDashType",
					"root[0].zzUnknown",
				]);
			}
		});

		it("reads an empty list of runs as an empty text, dropping the field", () => {
			const result = parse(text(validDoc([rect("r1", { text: [] })])));
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root[0]).toEqual(rect("r1"));
				expect(result.warnings).toEqual([
					{
						path: "root[0].text",
						message:
							"text was an empty list of runs: it is read as an empty text and the field is dropped on save.",
						severity: "warning",
						id: "r1",
					},
				]);
			}
		});

		it("warns about nothing when the doc it handed back is parsed again", () => {
			const parser = createCanvasParser({ plugins: [markdownPlugin] });
			const first = parser.parse(
				text(
					validDoc([
						rect("r1", { text: [] }),
						{ ...card, text: [{ text: "a" }] },
					]),
				),
			);
			expect(first.kind).toBe("ok");
			if (first.kind === "ok") {
				expect(first.warnings).toHaveLength(2);
				const second = parser.parse(JSON.stringify(first.doc));
				expect(second.kind).toBe("ok");
				if (second.kind === "ok") {
					expect(second.warnings).toEqual([]);
					expect(second.doc).toEqual(first.doc);
				}
			}
		});

		it("lists the migration's warnings before the strip's", () => {
			const result = parse(
				text(validDoc([rect("r1", { text: [], strokeDashType: "wavy" })])),
			);
			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.warnings.map((warning) => warning.path)).toEqual([
					"root[0].text",
					"root[0].strokeDashType",
				]);
			}
		});
	});

	describe("structure → semantics ordering (short-circuit)", () => {
		it("returns only structure-error when both structural and semantic errors exist (semantics does not run)", () => {
			// Combine a missing required field (structural) with a duplicate id (semantic)
			const result = parse(
				text(validDoc([rect("dup"), rect("dup"), { id: "u", type: "rect" }])),
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				// semantics did not run, so "duplicated" is not included
				expect(
					result.diagnostics.some((d) => d.message.includes("duplicated")),
				).toBe(false);
			}
		});

		it("returns structure-error when root is not an array (not internal-error)", () => {
			// Without short-circuiting, checkSemantics would throw on 5.forEach and yield internal-error.
			const result = parse(text({ version: 1, root: 5 }));
			expect(result.kind).toBe("structure-error");
		});
	});

	describe("a document nested too deep to be walked", () => {
		const DEEPER_THAN_THE_STACK = 20_000;
		const rectText = text(rect("leaf"));
		/** Built as text: JSON.stringify overflows on the value itself. */
		const nestedGroupsText = (groupCount: number): string =>
			`{"version":1,"root":[${Array.from(
				{ length: groupCount },
				(_, i) =>
					`{"id":"g${i}","type":"group","children":[${text(rect(`r${i}`))},`,
			).join("")}${rectText}${"]}".repeat(groupCount)}]}`;

		it("refuses groups nested past the stack as a structure-error naming the outermost one", () => {
			const result = parse(nestedGroupsText(DEEPER_THAN_THE_STACK));
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				expect(
					result.diagnostics.map(({ path, id }) => ({ path, id })),
				).toEqual([{ path: "root[0]", id: "g0" }]);
			}
		});

		it("refuses an unknown key's value nested past the stack the same way", () => {
			const result = parse(
				`{"version":1,"root":[${rectText}],"zz":${"[".repeat(DEEPER_THAN_THE_STACK)}${"]".repeat(DEEPER_THAN_THE_STACK)}}`,
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind === "structure-error") {
				expect(result.diagnostics.map(({ path }) => path)).toEqual(["zz"]);
			}
		});

		it("opens 120 groups inside one another", () => {
			expect(parse(nestedGroupsText(120)).kind).toBe("ok");
		});
	});

	describe("no-throw contract", () => {
		it.each(["", "null", "123", "true", '"str"', "[]", "{}", "[1,2,3]"])(
			"returns a union without throwing for input %j",
			(input) => {
				let result: CanvasParseResult | undefined;
				expect(() => {
					result = parse(input);
				}).not.toThrow();
				expect([
					"ok",
					"syntax-error",
					"structure-error",
					"semantic-error",
					"internal-error",
				]).toContain(result?.kind);
			},
		);
	});

	describe("groups holding fewer than two members", () => {
		const group = (
			id: string,
			children: unknown[],
			over: Record<string, unknown> = {},
		) => ({ id, type: "group", children, ...over });
		const okResult = (root: unknown[]) => {
			const result = parse(text(validDoc(root)));
			if (result.kind !== "ok") {
				throw new Error(`expected ok, got ${result.kind}`);
			}
			return result;
		};

		it("dissolves a one-member group, its member taking its index and its own fields going", () => {
			const result = okResult([
				rect("r1"),
				group("g1", [rect("r2")], { rotation: 30, meta: { name: "G" } }),
				rect("r3"),
			]);
			expect(result.doc.root).toEqual([rect("r1"), rect("r2"), rect("r3")]);
			expect(result.warnings).toEqual([
				{
					path: "root[1]",
					message:
						'Group "g1" holds one object: it is dissolved, the object taking its place, and the next save writes the document without the group.',
					severity: "warning",
					id: "g1",
				},
			]);
		});

		it("drops a group written with no members, with a warning rather than an error", () => {
			const result = okResult([rect("r1"), group("g1", [])]);
			expect(result.doc.root).toEqual([rect("r1")]);
			expect(result.warnings).toEqual([
				{
					path: "root[1]",
					message:
						'Group "g1" holds no object: it is dropped, and the next save writes the document without it.',
					severity: "warning",
					id: "g1",
				},
			]);
		});

		it("drops a group whose only member is an empty group, innermost first", () => {
			const result = okResult([group("a", [group("b", [])]), rect("r1")]);
			expect(result.doc.root).toEqual([rect("r1")]);
			expect(
				result.warnings.map((warning) => [warning.id, warning.path]),
			).toEqual([
				["b", "root[0].children[0]"],
				["a", "root[0]"],
			]);
		});

		it("counts a member of a type the parser does not know, and keeps it in the group's place", () => {
			const opaque = { id: "u1", type: "hexagram" };
			const result = okResult([group("g1", [opaque])]);
			expect(result.doc.root).toEqual([opaque]);
			expect(result.warnings.map((warning) => warning.id)).toEqual([
				"u1",
				"g1",
			]);
		});

		it("settles a group the strip emptied, its warning path in the stripped document's indices", () => {
			const idless = { type: "hexagram" };
			const result = okResult([idless, group("g1", [idless]), rect("r1")]);
			expect(result.doc.root).toEqual([rect("r1")]);
			expect(result.warnings.map((warning) => warning.path)).toEqual([
				"root[0].type",
				"root[1].children[0].type",
				"root[0]",
			]);
		});

		it("lists its warnings after the validators', and the member it puts in place has its unknown fields removed", () => {
			const result = okResult([group("g1", [rect("r1", { zzUnknown: 1 })])]);
			expect(result.doc.root).toEqual([rect("r1")]);
			expect(result.warnings.map((warning) => warning.path)).toEqual([
				"root[0].children[0].zzUnknown",
				"root[0]",
			]);
		});

		it("removes an unknown field from a group whose member it dissolves", () => {
			const result = okResult([
				group("g1", [rect("r1"), group("g2", [rect("r2")])], {
					zzUnknown: 1,
				}),
			]);
			expect(result.doc.root).toEqual([group("g1", [rect("r1"), rect("r2")])]);
		});

		it.each([
			[
				"whose only member is a connector",
				group("g1", [
					{
						id: "c1",
						type: "connector",
						points: [],
						source: { owner: { id: "r1" }, anchor: { kind: "center" } },
						target: { owner: { id: "r2" }, anchor: { kind: "center" } },
					},
				]),
			],
			["with an id that is not a string", group("g1", [rect("r3")], { id: 3 })],
			[
				"with a rotation that is not a number",
				group("g1", [rect("r3")], { rotation: "30" }),
			],
			[
				"with no id, emptied by the strip",
				{ type: "group", children: [{ type: "hexagram" }] },
			],
		])("still refuses a group %s as a structure error", (_, corruptGroup) => {
			expect(
				parse(text(validDoc([rect("r1"), rect("r2"), corruptGroup]))).kind,
			).toBe("structure-error");
		});

		it("refuses a connector ending on a group the strip emptied, as on any group", () => {
			const result = parse(
				text(
					validDoc([
						rect("r1"),
						{ id: "g1", type: "group", children: [{ type: "hexagram" }] },
						{
							id: "c1",
							type: "connector",
							points: [],
							source: { owner: { id: "r1" }, anchor: { kind: "center" } },
							target: { owner: { id: "g1" }, anchor: { kind: "center" } },
						},
					]),
				),
			);

			expect(result.kind).toBe("semantic-error");
		});
	});

	describe("a type other than the group declaring children", () => {
		const column = (children: unknown[]) => ({
			id: "col",
			type: "column",
			children,
		});
		const parseWith = (declared: boolean, root: unknown[]) =>
			createCanvasParser({
				presetDefinitions: presetDefinitionsWithColumn(declared),
			}).parse(text(validDoc(root)));
		const heldRoot = () => [
			column([
				{ type: "hexagram" },
				rect("r1", { zzUnknown: 1 }),
				{ id: "g1", type: "group", children: [rect("r2")] },
			]),
		];

		it("walks into its children, the strip, the key check and the group rule reaching them", () => {
			const result = parseWith(true, heldRoot());

			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root).toEqual([column([rect("r1"), rect("r2")])]);
				expect(
					result.warnings.map((warning) => [warning.path, warning.id]),
				).toEqual([
					["root[0].children[0].type", undefined],
					["root[0].children[0].zzUnknown", "r1"],
					["root[0].children[1]", "g1"],
				]);
			}
		});

		it("keeps the type itself with one child, the two-member rule being the group's", () => {
			const result = parseWith(true, [
				column([{ id: "g1", type: "group", children: [rect("r1")] }]),
			]);

			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root).toEqual([column([rect("r1")])]);
			}
		});

		it("does not walk into the same type left undeclared", () => {
			const result = parseWith(false, heldRoot());

			expect(result.kind).toBe("ok");
			if (result.kind === "ok") {
				expect(result.doc.root).toEqual(heldRoot());
				expect(result.warnings).toEqual([]);
			}
		});

		it("migrates an old form inside it only while it is declared", () => {
			const root = [column([rect("r1", { text: [] }), rect("r2")])];
			const declared = parseWith(true, root);
			const undeclared = parseWith(false, root);

			expect(declared.kind).toBe("ok");
			if (declared.kind === "ok") {
				expect(declared.doc.root).toEqual([column([rect("r1"), rect("r2")])]);
				expect(
					declared.warnings.map((warning) => [warning.path, warning.id]),
				).toEqual([["root[0].children[0].text", "r1"]]);
			}
			expect(undeclared.kind).toBe("ok");
			if (undeclared.kind === "ok") {
				expect(undeclared.doc.root).toEqual(root);
				expect(undeclared.warnings).toEqual([]);
			}
		});

		it("lets a connector end on what it holds only while it is declared", () => {
			const root = [
				column([rect("r1")]),
				rect("r2"),
				{
					id: "c1",
					type: "connector",
					points: [],
					source: { owner: { id: "r1" }, anchor: { kind: "center" } },
					target: { owner: { id: "r2" }, anchor: { kind: "center" } },
				},
			];

			expect(parseWith(true, root).kind).toBe("ok");
			expect(parseWith(false, root).kind).toBe("semantic-error");
		});
	});

	describe("internal-error path", () => {
		it("returns internal-error (with a message) when an unexpected exception occurs during validation", async () => {
			// Make a validator throw temporarily. vi.doMock + dynamic import confines it to this test.
			vi.resetModules();
			vi.doMock("../checkSemantics", () => ({
				checkSemantics: () => {
					throw new Error("boom from semantics");
				},
			}));
			try {
				const { createCanvasParser: freshCreateCanvasParser } =
					await import("../createCanvasParser");
				const result = freshCreateCanvasParser().parse(text(validDoc()));
				expect(result.kind).toBe("internal-error");
				if (result.kind === "internal-error") {
					expect(result.message).toContain("boom from semantics");
				}
			} finally {
				vi.doUnmock("../checkSemantics");
				vi.resetModules();
			}
		});
	});
});

describe("parse: a poly shape's curve handles", () => {
	const curvedPolygon = {
		id: "p1",
		type: "polygon",
		points: [
			{ x: 0, y: 0, handleOut: { x: 30, y: 0 } },
			{ x: 100, y: 0, handleIn: { x: -30, y: 0 }, handleOut: { x: 0, y: 0 } },
			{ x: 50, y: 80 },
		],
	};

	it("keeps a polygon's and a polyline's handles, with no warning", () => {
		const curvedPolyline = {
			id: "l1",
			type: "polyline",
			points: [
				{ x: 0, y: 0, handleIn: { x: 5, y: 5 } },
				{ x: 100, y: 0, handleIn: { x: 0, y: -40 }, handleOut: { x: 9, y: 9 } },
			],
		};
		const result = parse(text(validDoc([curvedPolygon, curvedPolyline])));
		expect(result.kind).toBe("ok");
		if (result.kind !== "ok") {
			return;
		}
		expect(result.warnings).toEqual([]);
		expect(result.doc.root).toEqual([curvedPolygon, curvedPolyline]);
	});

	it("drops an unknown name inside a handle and keeps the handle", () => {
		const result = parse(
			text(
				validDoc([
					{
						...curvedPolygon,
						points: [
							{ x: 0, y: 0, handleOut: { x: 30, y: 0, z: 1 } },
							...curvedPolygon.points.slice(1),
						],
					},
				]),
			),
		);
		expect(result.kind).toBe("ok");
		if (result.kind !== "ok") {
			return;
		}
		expect(result.warnings.map((warning) => warning.path)).toEqual([
			"root[0].points[0].handleOut.z",
		]);
		expect(result.doc.root[0]).toEqual(curvedPolygon);
	});

	it("rejects a handle that is not an offset of numbers, at its own path", () => {
		const result = parse(
			text(
				validDoc([
					{
						...curvedPolygon,
						points: [
							curvedPolygon.points[0],
							{ x: 100, y: 0, handleIn: { x: "a", y: 0 } },
							curvedPolygon.points[2],
						],
					},
				]),
			),
		);
		expect(result.kind).toBe("structure-error");
		if (result.kind !== "structure-error") {
			return;
		}
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				path: "root[0].points[1].handleIn",
				severity: "error",
			}),
		);
	});

	it("still warns about and drops a connector vertex's handle", () => {
		const result = parse(
			text(
				validDoc([
					rect("a"),
					rect("b", { x: 100 }),
					{
						id: "c1",
						type: "connector",
						source: { owner: { id: "a" }, anchor: { kind: "center" } },
						target: { owner: { id: "b" }, anchor: { kind: "center" } },
						routing: "straight",
						points: [{ x: 50, y: 50, handleIn: { x: 1, y: 1 } }],
					},
				]),
			),
		);
		expect(result.kind).toBe("ok");
		if (result.kind !== "ok") {
			return;
		}
		expect(result.warnings.map((warning) => warning.path)).toEqual([
			"root[2].points[0].handleIn",
		]);
		expect(result.doc.root[2]).toMatchObject({ points: [{ x: 50, y: 50 }] });
		expect(result.doc.root[2]).not.toHaveProperty(["points", 0, "handleIn"]);
	});

	it("warns about and drops a connector vertex's malformed handle rather than failing", () => {
		const result = parse(
			text(
				validDoc([
					rect("a"),
					rect("b", { x: 100 }),
					{
						id: "c1",
						type: "connector",
						source: { owner: { id: "a" }, anchor: { kind: "center" } },
						target: { owner: { id: "b" }, anchor: { kind: "center" } },
						routing: "straight",
						points: [{ x: 50, y: 50, handleIn: "x" }],
					},
				]),
			),
		);
		expect(result.kind).toBe("ok");
		if (result.kind !== "ok") {
			return;
		}
		expect(result.warnings.map((warning) => warning.path)).toEqual([
			"root[2].points[0].handleIn",
		]);
		expect(result.doc.root[2]).toMatchObject({ points: [{ x: 50, y: 50 }] });
		expect(result.doc.root[2]).not.toHaveProperty(["points", 0, "handleIn"]);
	});
});

describe("createCanvasParser: one shape with more invalid entries than a call can take as arguments", () => {
	it("opens a polyline whose vertices each carry an unknown enum value, with a warning per vertex", () => {
		const points = Array.from({ length: OVER_ARGUMENT_LIMIT }, (_, index) => ({
			x: index,
			y: 0,
			textAlign: "zzUnknown",
		}));

		const result = parse(
			text(validDoc([{ id: "p1", type: "polyline", points }])),
		);

		if (result.kind !== "ok") {
			throw new Error(`expected ok, got ${result.kind}`);
		}
		expect(result.warnings.map(({ path }) => path)).toEqual(
			points.map((_, index) => `root[0].points[${index}].textAlign`),
		);
	}, 20_000);

	it("reports every run of a connector label whose text is not a string", () => {
		const runs = Array.from({ length: OVER_ARGUMENT_LIMIT }, () => ({
			text: 1,
		}));

		const result = parse(
			text(
				validDoc([
					rect("r1"),
					{
						id: "c1",
						type: "connector",
						points: [],
						source: { owner: { id: "r1" }, anchor: { kind: "center" } },
						target: { anchor: { kind: "free", point: { x: 99, y: 99 } } },
						label: { text: runs },
					},
				]),
			),
		);

		if (result.kind !== "structure-error") {
			throw new Error(`expected structure-error, got ${result.kind}`);
		}
		expect(result.diagnostics.map(({ path }) => path)).toEqual(
			runs.map((_, index) => `root[1].label.text[${index}].text`),
		);
	}, 20_000);
});
