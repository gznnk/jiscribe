import { describe, it, expect } from "vitest";

import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { createDocValidatorRegistry } from "../../registries/ObjectDocValidatorRegistry";
import { checkStructure as checkStructureWithRegistry } from "../checkStructure";

// checkStructure delegates per-type validation and known-type checks to a registry,
// which the parser builds per instance; the built-in set is the same precondition
// production has. Wrapped so every single-arg call site below stays unchanged.
const registry = createDocValidatorRegistry();
const checkStructure = (doc: unknown): SemanticDiagnostic[] =>
	checkStructureWithRegistry(doc, registry).diagnostics;

// ─── Fixture helpers ─────────────────────────────────────────
const rect = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	...over,
});
const ellipse = (id: string) => ({
	id,
	type: "ellipse",
	cx: 0,
	cy: 0,
	rx: 5,
	ry: 5,
});
const polyline = (id: string) => ({
	id,
	type: "polyline",
	points: [
		{ x: 0, y: 0 },
		{ x: 1, y: 1 },
	],
});
const group = (
	id: string,
	children: unknown[],
	over: Record<string, unknown> = {},
) => ({
	id,
	type: "group",
	children,
	...over,
});
const ownedRef = (ownerId: string) => ({
	owner: { id: ownerId },
	anchor: { kind: "center" },
});
const connector = (id: string, source: unknown, target: unknown) => ({
	id,
	type: "connector",
	points: [],
	source,
	target,
});
const doc = (root: unknown[], over: Record<string, unknown> = {}) => ({
	version: 1,
	root,
	...over,
});

const has = (
	errors: SemanticDiagnostic[],
	path: string,
	substr: string,
): boolean => errors.some((e) => e.path === path && e.message.includes(substr));

// ─── Top-level document structure ───────────────────────────────────────
describe("checkStructure: top-level document", () => {
	it.each([
		["null", null],
		["array", []],
		["string", "x"],
		["number", 42],
	])("a non-object (%s) yields a '/' error", (_label, input) => {
		const errors = checkStructure(input);
		expect(has(errors, "/", "must be an object")).toBe(true);
	});

	it("a missing version is an error", () => {
		expect(has(checkStructure({ root: [] }), "version", "must be 1")).toBe(
			true,
		);
	});

	it.each([
		["string '1'", "1"],
		["v2 (strict: only v1 format is supported)", 2],
		["decimal 1.5", 1.5],
		["0", 0],
		["negative", -1],
	])("an invalid version (%s) is an error", (_label, version) => {
		const errors = checkStructure({ version, root: [] });
		expect(has(errors, "version", "must be 1")).toBe(true);
	});

	it("version=1 + empty root yields no structural error (an empty canvas is valid)", () => {
		expect(checkStructure(doc([]))).toEqual([]);
	});

	it.each([
		["missing", {}],
		["object", { root: {} }],
		["string", { root: "x" }],
	])("root not being an array (%s) is an error", (_label, partial) => {
		const errors = checkStructure({ version: 1, ...partial });
		expect(has(errors, "root", "must be an array")).toBe(true);
	});

	it("multiple defects accumulate (version + root)", () => {
		const errors = checkStructure({ version: 2, root: 5 });
		expect(has(errors, "version", "must be 1")).toBe(true);
		expect(has(errors, "root", "must be an array")).toBe(true);
	});
});

// ─── Legacy connectors field ─────────────────────────
describe("checkStructure: legacy connectors field", () => {
	it("fails fast with an error when a top-level connectors field is present", () => {
		const errors = checkStructure({ version: 1, root: [], connectors: [] });
		expect(errors.some((e) => e.path === "connectors")).toBe(true);
	});

	it("is not an error when the connectors key is absent", () => {
		expect(checkStructure(doc([])).some((e) => e.path === "connectors")).toBe(
			false,
		);
	});

	it("is reported once: the legacy error, not also as an unknown root key", () => {
		const result = checkStructureWithRegistry(
			{ version: 1, root: [], connectors: [] },
			registry,
		);
		const reports = result.diagnostics.filter((e) => e.path === "connectors");
		expect(reports).toHaveLength(1);
		expect(reports[0].severity).toBe("error");
		expect(result.unknownKeyRemovals).toEqual([]);
	});
});

// ─── Names the document frame does not hold ──────────────────────
describe("checkStructure: unknown frame keys", () => {
	it("reports an unknown root key as a warning and asks for its removal", () => {
		const input = doc([], { connectorStyle: "curvy" });
		const result = checkStructureWithRegistry(input, registry);
		expect(result.diagnostics).toEqual([
			{
				path: "connectorStyle",
				message:
					'Unknown property "connectorStyle" on the document: it was ignored and will be dropped on save.',
				severity: "warning",
				unknownKeyPath: ["connectorStyle"],
			},
		]);
		expect(result.unknownKeyRemovals).toEqual([
			{ target: input, keyPath: ["connectorStyle"] },
		]);
	});

	it("reports every unknown root key, the known ones untouched", () => {
		const errors = checkStructure(
			doc([], { $schema: "s", background: "#fff", zz: 1, yy: 2 }),
		);
		expect(errors.map((e) => e.path)).toEqual(["zz", "yy"]);
	});

	it("reports an unknown view key under the document", () => {
		const input = doc([], { view: { open: "fit-all", zoom: 2 } });
		const result = checkStructureWithRegistry(input, registry);
		expect(result.diagnostics).toEqual([
			{
				path: "view.zoom",
				message:
					'Unknown property "zoom" on the document\'s "view": it was ignored and will be dropped on save.',
				severity: "warning",
				unknownKeyPath: ["view", "zoom"],
			},
		]);
		expect(result.unknownKeyRemovals).toEqual([
			{ target: input, keyPath: ["view", "zoom"] },
		]);
	});

	it("reports an unknown view.padding side", () => {
		const input = doc([], { view: { padding: { top: 8, middle: 4 } } });
		const result = checkStructureWithRegistry(input, registry);
		expect(result.diagnostics.map((e) => e.path)).toEqual([
			"view.padding.middle",
		]);
		expect(result.unknownKeyRemovals).toEqual([
			{ target: input, keyPath: ["view", "padding", "middle"] },
		]);
	});

	it("does not look into a non-object view or padding (already an error)", () => {
		expect(checkStructure(doc([], { view: 3 })).map((e) => e.severity)).toEqual(
			["error"],
		);
		expect(
			checkStructure(doc([], { view: { padding: 3 } })).map((e) => e.severity),
		).toEqual(["error"]);
	});

	it("reports no unknown key for a fully declared view", () => {
		const view = {
			padding: { top: 1, right: 2, bottom: 3, left: 4 },
			open: "fit-all",
			scroll: "content",
		};
		expect(checkStructure(doc([], { view }))).toEqual([]);
	});
});

// ─── $schema ─────────────────────────────────────────────
describe("checkStructure: $schema", () => {
	it("accepts a string, which is tolerated on input", () => {
		expect(
			checkStructure(doc([], { $schema: "https://example/s.json" })),
		).toEqual([]);
	});

	it.each([
		["number", 1],
		["object", {}],
		["null", null],
	])("a non-string $schema (%s) is an error", (_label, $schema) => {
		const errors = checkStructure(doc([], { $schema }));
		expect(has(errors, "$schema", "must be a string")).toBe(true);
	});
});

// ─── meta ────────────────────────────────────────────────
describe("checkStructure: meta", () => {
	it("accepts an omitted meta and a fully filled one", () => {
		expect(checkStructure(doc([rect("r1")]))).toEqual([]);
		expect(
			checkStructure(
				doc([
					rect("r1", {
						meta: { name: "n", description: "d", reference: "./other.jis" },
					}),
				]),
			),
		).toEqual([]);
	});

	it.each([
		["number", 1],
		["string", "x"],
		["array", []],
		["null", null],
	])("a non-object meta (%s) is an error", (_label, meta) => {
		const errors = checkStructure(doc([rect("r1", { meta })]));
		expect(has(errors, "root[0].meta", "must be an object")).toBe(true);
	});

	it.each(["name", "description", "reference"])(
		"a non-string meta.%s is an error",
		(member) => {
			const errors = checkStructure(
				doc([rect("r1", { meta: { [member]: 1 } })]),
			);
			expect(has(errors, `root[0].meta.${member}`, "must be a string")).toBe(
				true,
			);
		},
	);

	it("reports every malformed member, not just the first", () => {
		const errors = checkStructure(
			doc([rect("r1", { meta: { name: 1, reference: 2 } })]),
		);
		expect(errors.map((e) => e.path)).toEqual([
			"root[0].meta.name",
			"root[0].meta.reference",
		]);
	});

	it("keeps meta open past the named members", () => {
		expect(
			checkStructure(doc([rect("r1", { meta: { author: { id: 7 } } })])),
		).toEqual([]);
	});

	it("leaves an opaque object's meta alone (nothing inside it is read)", () => {
		expect(
			checkStructure(doc([{ id: "u1", type: "hexagram", meta: 7 }])),
		).toEqual([]);
	});

	it("reports a group child's meta at the child's own path", () => {
		const errors = checkStructure(
			doc([group("g1", [rect("r1", { meta: 7 })])]),
		);
		expect(has(errors, "root[0].children[0].meta", "must be an object")).toBe(
			true,
		);
	});
});

// ─── The document's own meta ─────────────────────────────
describe("checkStructure: document meta", () => {
	it("accepts the document's meta, open past the named members", () => {
		expect(
			checkStructure(
				doc([], {
					meta: { name: "n", description: "d", author: { id: 7 } },
				}),
			),
		).toEqual([]);
	});

	it.each([
		["number", 1],
		["string", "x"],
		["array", []],
		["null", null],
	])("a non-object document meta (%s) is an error", (_label, meta) => {
		const errors = checkStructure(doc([], { meta }));
		expect(has(errors, "meta", "must be an object")).toBe(true);
	});

	it.each(["name", "description", "reference"])(
		"a non-string document meta.%s is an error",
		(member) => {
			const errors = checkStructure(doc([], { meta: { [member]: 1 } }));
			expect(has(errors, `meta.${member}`, "must be a string")).toBe(true);
		},
	);
});

// ─── Canvas surface background ───────────────────────────
describe("checkStructure: background", () => {
	it.each([
		["a declaration breakout", "red; } body { background: black"],
		["a url()", "url(http://evil.example/x)"],
	])("an unsafe background (%s) is an error", (_label, background) => {
		const errors = checkStructure(doc([], { background }));
		expect(has(errors, "background", "safe CSS color value")).toBe(true);
	});

	it.each([
		["hex", "#fdf6e3"],
		["rgb()", "rgb(20 22 26)"],
		["keyword", "transparent"],
	])("an ordinary color (%s) is not an error", (_label, background) => {
		expect(checkStructure(doc([], { background }))).toEqual([]);
	});

	it("an omitted background is not an error (it means follow the theme)", () => {
		expect(checkStructure(doc([])).some((e) => e.path === "background")).toBe(
			false,
		);
	});

	it("a non-string background is an error", () => {
		const errors = checkStructure(doc([], { background: 42 }));
		expect(has(errors, "background", "safe CSS color value")).toBe(true);
	});
});

// ─── Common node fields (validateObjectNode) ───────────────────
describe("checkStructure: common node fields", () => {
	it.each([
		["null", null],
		["string", "x"],
		["number", 1],
		["array", []],
	])(
		"a non-object root element (%s) is 'must be an object'",
		(_label, node) => {
			const errors = checkStructure(doc([node]));
			expect(has(errors, "root[0]", "must be an object")).toBe(true);
		},
	);

	it.each([
		["missing", {}],
		["empty string", { id: "" }],
		["number", { id: 1 }],
	])("an invalid id (%s) is a non-empty string error", (_label, idPart) => {
		const errors = checkStructure(doc([{ type: "rect", ...idPart }]));
		expect(has(errors, "root[0].id", "non-empty string")).toBe(true);
	});

	it.each(["__proto__", "constructor", "hasOwnProperty"])(
		"an id that is a property name of Object.prototype (%s) is an error",
		(id) => {
			const errors = checkStructure(doc([{ type: "rect", id }]));
			expect(has(errors, "root[0].id", "Object.prototype")).toBe(true);
		},
	);

	it("a missing type yields only a type error and skips per-type validation (early return)", () => {
		// Even with a broken width, without a type it does not proceed to rect validation
		const errors = checkStructure(doc([{ id: "x", width: "bad" }]));
		expect(has(errors, "root[0].type", "must be a string")).toBe(true);
		expect(errors.some((e) => e.path === "root[0].width")).toBe(false);
	});

	it("a numeric type is a type error", () => {
		const errors = checkStructure(doc([{ id: "x", type: 1 }]));
		expect(has(errors, "root[0].type", "must be a string")).toBe(true);
	});
});

// ─── Unknown type ────────────────────────────────────────────────────
describe("checkStructure: unknown type", () => {
	it("accepts an unknown type at the root as an opaque object", () => {
		const errors = checkStructure(
			doc([{ id: "x1", type: "rectangle", width: "not checked" }]),
		);
		expect(errors).toEqual([]);
	});

	it("accepts an unknown type in a group's children without walking its own children", () => {
		const errors = checkStructure(
			doc([
				group("g1", [
					{ id: "c1", type: "nope", children: [{ id: "bad", type: "rect" }] },
				]),
			]),
		);
		expect(errors).toEqual([]);
	});

	it("still requires an unknown-type object to carry an id", () => {
		const errors = checkStructure(doc([{ type: "rectangle" }]));
		expect(has(errors, "root[0].id", "must be a non-empty string")).toBe(true);
	});
});

// ─── Delegation to per-type validation ─────────────────────────────────────────────
describe("checkStructure: delegation to per-type validation", () => {
	it("surfaces a missing rect width via structure validation", () => {
		const errors = checkStructure(
			doc([{ id: "r", type: "rect", x: 0, y: 0, height: 10 }]),
		);
		expect(has(errors, "root[0].width", "must be a number")).toBe(true);
	});

	it("surfaces a missing ellipse cx", () => {
		const errors = checkStructure(
			doc([{ id: "e", type: "ellipse", cy: 0, rx: 5, ry: 5 }]),
		);
		expect(has(errors, "root[0].cx", "must be a number")).toBe(true);
	});

	it("yields no per-type error for a valid rect", () => {
		expect(checkStructure(doc([rect("r")]))).toEqual([]);
	});
});

// ─── group children ────────────────────────────────────────────
describe("checkStructure: group children", () => {
	it("missing children is 'must be an array'", () => {
		const errors = checkStructure(doc([{ id: "g1", type: "group" }]));
		expect(has(errors, "root[0].children", "must be an array")).toBe(true);
	});

	it("empty children is an error", () => {
		const errors = checkStructure(doc([group("g1", [])]));
		expect(has(errors, "root[0].children", "at least one child")).toBe(true);
	});

	it("also rejects a nested empty group", () => {
		const errors = checkStructure(
			doc([group("g1", [rect("r1"), group("g2", [])])]),
		);
		expect(
			has(errors, "root[0].children[1].children", "at least one child"),
		).toBe(true);
	});

	it("a non-object child is 'must be an object'", () => {
		const errors = checkStructure(doc([group("g1", [null])]));
		expect(has(errors, "root[0].children[0]", "must be an object")).toBe(true);
	});

	it("surfaces a child's per-type error at the correct path", () => {
		const errors = checkStructure(
			doc([group("g1", [{ id: "r", type: "rect", x: 0, y: 0, height: 10 }])]),
		);
		expect(has(errors, "root[0].children[0].width", "must be a number")).toBe(
			true,
		);
	});

	it("computes an accurate path for deep nesting (group>group>rect)", () => {
		const errors = checkStructure(
			doc([
				group("g1", [
					group("g2", [{ id: "r", type: "rect", x: 0, y: 0, height: 10 }]),
				]),
			]),
		);
		expect(
			has(errors, "root[0].children[0].children[0].width", "must be a number"),
		).toBe(true);
	});

	it("a group with children is not an error", () => {
		expect(checkStructure(doc([group("g1", [rect("r1")])]))).toEqual([]);
	});
});

// ─── Connectors are top-level only ──────────────────────────────────
describe("checkStructure: connector placement", () => {
	const conn = connector("c1", ownedRef("r1"), ownedRef("r2"));

	it("is an error when a connector appears in a group's children", () => {
		const errors = checkStructure(doc([group("g1", [conn])]));
		expect(has(errors, "root[0].children[0]", "top-level")).toBe(true);
	});

	it("a connector at the root does not yield an 'inside a group' error", () => {
		const errors = checkStructure(doc([conn]));
		expect(errors.some((e) => e.message.includes("inside a group"))).toBe(
			false,
		);
	});

	it("a connector with both endpoints free is rejected by per-type validation (free-free rejected at the boundary)", () => {
		const freeRef = (x: number, y: number) => ({
			anchor: { kind: "free", point: { x, y } },
		});
		const errors = checkStructure(
			doc([connector("c1", freeRef(0, 0), freeRef(9, 9))]),
		);
		expect(has(errors, "root[0]", "at least one owned endpoint")).toBe(true);
	});
});

// ─── Happy path ────────────────────────────────────────
describe("checkStructure: happy path", () => {
	it("a mix of rect / ellipse / polyline / group (with children) / connector has no errors", () => {
		const valid = doc([
			rect("r1"),
			ellipse("e1"),
			polyline("p1"),
			group("g1", [rect("gr1")]),
			connector("c1", ownedRef("r1"), ownedRef("e1")),
		]);
		expect(checkStructure(valid)).toEqual([]);
	});
});

// ─── Flow ────────────────────────────────────────
describe("checkStructure: flow", () => {
	const flow = (
		id: string,
		children: unknown[],
		over: Record<string, unknown> = {},
	) => ({ id, type: "flow", x: 0, y: 0, width: 720, children, ...over });
	const text = (id: string) => ({ id, type: "text", x: 0, y: 0, text: "a" });

	it("accepts an empty flow, and one leaving its height out", () => {
		expect(checkStructure(doc([flow("f1", [])]))).toEqual([]);
	});

	it("accepts texts, shapes, an unturned group and an unknown type as children", () => {
		expect(
			checkStructure(
				doc([
					flow("f1", [
						text("t1"),
						rect("r1", { rotation: 30 }),
						group("g1", [rect("gr1", { rotation: 45 })]),
						{ id: "o1", type: "somePluginShape" },
					]),
				]),
			),
		).toEqual([]);
	});

	it("refuses a flow inside a group", () => {
		const errors = checkStructure(doc([group("g1", [flow("f1", [])])]));
		expect(
			has(
				errors,
				"root[0].children[0]",
				"flow must be a top-level entry of 'root', not inside a group's children",
			),
		).toBe(true);
	});

	it("refuses a flow inside a flow", () => {
		const errors = checkStructure(doc([flow("f1", [flow("f2", [])])]));
		expect(
			has(
				errors,
				"root[0].children[0]",
				"flow must be a top-level entry of 'root', not inside a flow's children",
			),
		).toBe(true);
	});

	it("refuses a connector inside a flow", () => {
		const errors = checkStructure(
			doc([
				rect("a"),
				rect("b"),
				flow("f1", [connector("c1", ownedRef("a"), ownedRef("b"))]),
			]),
		);
		expect(
			has(
				errors,
				"root[2].children[0]",
				"connector must be a top-level entry of 'root', not inside a flow's children",
			),
		).toBe(true);
	});

	it("refuses a rotated group as a direct child, and lets one inside a group pass", () => {
		const errors = checkStructure(
			doc([flow("f1", [group("g1", [rect("r1")], { rotation: 90 })])]),
		);
		expect(has(errors, "root[0].children[0]", "a group rotated by 90°")).toBe(
			true,
		);
		expect(
			checkStructure(
				doc([
					flow("f1", [
						group("g1", [group("g2", [rect("r1")], { rotation: 90 })]),
					]),
				]),
			),
		).toEqual([]);
	});

	it("refuses children that are not an array", () => {
		const errors = checkStructure(
			doc([{ id: "f1", type: "flow", x: 0, y: 0, width: 720 }]),
		);
		expect(has(errors, "root[0].children", "must be an array")).toBe(true);
	});

	it("refuses a width under 80", () => {
		const errors = checkStructure(doc([flow("f1", [], { width: 79 })]));
		expect(has(errors, "root[0].width", "must be >= 80")).toBe(true);
		expect(checkStructure(doc([flow("f1", [], { width: 80 })]))).toEqual([]);
	});

	it("refuses a padding under 0 or leaving less than 40 between the sides", () => {
		expect(
			has(
				checkStructure(doc([flow("f1", [], { padding: -1 })])),
				"root[0].padding",
				"must be >= 0",
			),
		).toBe(true);
		expect(
			has(
				checkStructure(doc([flow("f1", [], { width: 100, padding: 31 })])),
				"root[0].padding",
				"must be <= 30",
			),
		).toBe(true);
		expect(
			checkStructure(doc([flow("f1", [], { width: 100, padding: 30 })])),
		).toEqual([]);
	});

	it("refuses a gap under 0", () => {
		expect(
			has(
				checkStructure(doc([flow("f1", [], { gap: -1 })])),
				"root[0].gap",
				"must be >= 0",
			),
		).toBe(true);
		expect(checkStructure(doc([flow("f1", [], { gap: 0 })]))).toEqual([]);
	});
});
