import { describe, expect, it } from "vitest";

import { createDocValidatorRegistry } from "../../../registries/ObjectDocValidatorRegistry";
import { createCanvasParser } from "../../createCanvasParser";
import { stripUnknownContent } from "../stripUnknownContent";

// stripUnknownContent decides known/unknown via the registry, so use the same
// precondition as production (the parser hands it the built-in set).
const registry = createDocValidatorRegistry();

const strip = (data: unknown) => stripUnknownContent(data, registry);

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
const unknownShape = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "hexagram",
	x: 0,
	y: 0,
	...over,
});
/** An unknown type with nothing to keep it in place by: the one the strip still removes. */
const idlessShape = (over: Record<string, unknown> = {}) => ({
	type: "hexagram",
	x: 0,
	y: 0,
	...over,
});
const group = (id: string, children: unknown[]) => ({
	id,
	type: "group",
	children,
});
const ownedRef = (ownerId: string) => ({
	owner: { id: ownerId },
	anchor: { kind: "center" },
});
const freeRef = (x: number, y: number) => ({ position: { x, y } });
const connector = (id: string, source: unknown, target: unknown) => ({
	id,
	type: "connector",
	points: [],
	source,
	target,
});
const doc = (root: unknown[]) => ({ version: 1, root });
const rootIds = (data: unknown) =>
	((data as { root: { id: string }[] }).root ?? []).map((o) => o.id);

describe("stripUnknownContent", () => {
	it("returns the input unchanged when every type is known", () => {
		const input = doc([rect("r1"), group("g1", [rect("r2")])]);
		const result = strip(input);
		expect(result.data).toBe(input);
		expect(result.warnings).toEqual([]);
	});

	it("returns non-document input unchanged (left to checkStructure)", () => {
		expect(strip(null).data).toBe(null);
		expect(strip({ version: 1 }).warnings).toEqual([]);
	});

	it("preserves top-level fields such as $schema and background when stripping", () => {
		const result = strip({
			$schema: "https://example/s.json",
			version: 1,
			background: "#fff",
			root: [rect("r1"), idlessShape()],
		});
		const stripped = result.data as Record<string, unknown>;
		expect(stripped.$schema).toBe("https://example/s.json");
		expect(stripped.version).toBe(1);
		expect(stripped.background).toBe("#fff");
		expect(rootIds(result.data)).toEqual(["r1"]);
	});

	it("keeps an unknown-type object at the root in place, with a warning", () => {
		const unknownObject = unknownShape("u1");
		const result = strip(doc([rect("r1"), unknownObject, rect("r2")]));
		expect(rootIds(result.data)).toEqual(["r1", "u1", "r2"]);
		expect((result.data as { root: unknown[] }).root[1]).toBe(unknownObject);
		expect(result.warnings).toHaveLength(1);
		expect(result.warnings[0].path).toBe("root[1].type");
		expect(result.warnings[0].id).toBe("u1");
		expect(result.warnings[0].message).toBe(
			'Object type "hexagram" is not a type this build knows: the object is kept as it is but not drawn.',
		);
		expect(result.warnings[0].keptOnSave).toBe(true);
	});

	it("keeps an unknown-type child in its place among the group's children", () => {
		const result = strip(
			doc([group("g1", [rect("r1"), unknownShape("u1"), rect("r2")])]),
		);
		const g = (result.data as { root: { children: { id: string }[] }[] })
			.root[0];
		expect(g.children.map((c) => c.id)).toEqual(["r1", "u1", "r2"]);
		expect(result.warnings.map((w) => w.path)).toEqual([
			"root[0].children[1].type",
		]);
	});

	it("keeps a group whose children all have unknown types", () => {
		const result = strip(doc([group("g1", [unknownShape("u1")]), rect("r1")]));
		expect(rootIds(result.data)).toEqual(["g1", "r1"]);
		expect(result.warnings.map((w) => w.id)).toEqual(["u1"]);
	});

	it("leaves the inside of an unknown-type object alone: no enum strip, no walk into its children", () => {
		const unknownObject = unknownShape("u1", {
			strokeDashType: "wavy",
			children: [unknownShape("u2"), { type: "nope" }],
		});
		const result = strip(doc([unknownObject]));
		expect((result.data as { root: unknown[] }).root[0]).toBe(unknownObject);
		expect(result.warnings.map((w) => w.path)).toEqual(["root[0].type"]);
	});

	it("keeps a connector attached to an unknown-type object", () => {
		const result = strip(
			doc([
				rect("r1"),
				unknownShape("u1"),
				connector("c1", ownedRef("r1"), ownedRef("u1")),
			]),
		);
		expect(rootIds(result.data)).toEqual(["r1", "u1", "c1"]);
	});

	it("removes an unknown-type object without an id, which nothing could keep in place", () => {
		const result = strip(doc([rect("r1"), idlessShape()]));
		expect(rootIds(result.data)).toEqual(["r1"]);
		expect(result.warnings).toHaveLength(1);
		expect(result.warnings[0].path).toBe("root[1].type");
		expect(result.warnings[0].id).toBeUndefined();
		expect(result.warnings[0].message).toContain("will be dropped on save");
		expect(result.warnings[0].keptOnSave).toBeUndefined();
	});

	it("keeps a group whose children were all removed, emptied (left to settleGroupTree)", () => {
		const result = strip(
			doc([group("g1", [group("g2", [idlessShape()])]), rect("r1")]),
		);
		expect(rootIds(result.data)).toEqual(["g1", "r1"]);
		expect(
			(result.data as { root: { children: unknown[] }[] }).root[0].children,
		).toEqual([group("g2", [])]);
		expect(result.warnings.map((w) => w.path)).toEqual([
			"root[0].children[0].children[0].type",
		]);
	});

	it("keeps a group authored with no children (left to settleGroupTree)", () => {
		const input = doc([group("g1", [])]);
		const result = strip(input);
		expect(result.data).toBe(input);
		expect(result.warnings).toEqual([]);
	});

	it("removes a connector attached to a descendant of a removed subtree", () => {
		// The removed object carries children of its own: the whole subtree goes,
		// and connectors to any of its descendants go with it.
		const result = strip(
			doc([
				rect("r1"),
				idlessShape({ children: [rect("r2")] }),
				connector("c1", ownedRef("r1"), ownedRef("r2")),
			]),
		);
		expect(rootIds(result.data)).toEqual(["r1"]);
		const connectorWarning = result.warnings.find((w) => w.id === "c1");
		expect(connectorWarning?.path).toBe("root[2]");
	});

	it("keeps a connector whose owner never existed (left to checkSemantics)", () => {
		const result = strip(
			doc([rect("r1"), connector("c1", ownedRef("r1"), ownedRef("ghost"))]),
		);
		expect(rootIds(result.data)).toEqual(["r1", "c1"]);
		expect(result.warnings).toEqual([]);
	});

	it("leaves corrupt entries in place (left to checkStructure)", () => {
		const result = strip(
			doc(["not-an-object", { id: "x", type: 1 }, rect("r1")]),
		);
		expect((result.data as { root: unknown[] }).root).toHaveLength(3);
		expect(result.warnings).toEqual([]);
	});

	describe("unknown anchor kinds", () => {
		const anchoredRef = (ownerId: string, kind: unknown) => ({
			owner: { id: ownerId },
			anchor: { kind },
		});

		it("removes a connector whose source anchor names an unknown kind", () => {
			const result = strip(
				doc([
					rect("r1"),
					connector("c1", anchoredRef("r1", "magnetic"), freeRef(5, 5)),
					connector("c2", ownedRef("r1"), freeRef(5, 5)),
				]),
			);
			expect(rootIds(result.data)).toEqual(["r1", "c2"]);
			expect(result.warnings).toHaveLength(1);
			expect(result.warnings[0].path).toBe("root[1].source.anchor.kind");
			expect(result.warnings[0].id).toBe("c1");
			expect(result.warnings[0].message).toContain(
				'Unknown anchor kind "magnetic"',
			);
		});

		it("removes a connector whose target anchor names an unknown kind", () => {
			const result = strip(
				doc([
					rect("r1"),
					connector("c1", ownedRef("r1"), anchoredRef("r1", "magnetic")),
				]),
			);
			expect(rootIds(result.data)).toEqual(["r1"]);
			expect(result.warnings[0].path).toBe("root[1].target.anchor.kind");
		});

		it("keeps a known kind used in the wrong position (left to checkStructure)", () => {
			// "free" on an owned endpoint is a mismatch, not an unknown value.
			const result = strip(
				doc([
					rect("r1"),
					connector("c1", anchoredRef("r1", "free"), freeRef(5, 5)),
				]),
			);
			expect(rootIds(result.data)).toEqual(["r1", "c1"]);
			expect(result.warnings).toEqual([]);
		});

		it("keeps a non-string kind (left to checkStructure)", () => {
			const result = strip(
				doc([
					rect("r1"),
					connector("c1", anchoredRef("r1", 42), freeRef(5, 5)),
				]),
			);
			expect(rootIds(result.data)).toEqual(["r1", "c1"]);
			expect(result.warnings).toEqual([]);
		});

		it("reports the connector removal instead of its own unknown enum fields", () => {
			const result = strip(
				doc([
					rect("r1"),
					{
						...connector("c1", anchoredRef("r1", "magnetic"), freeRef(5, 5)),
						routing: "curvy",
					},
				]),
			);
			expect(result.warnings).toHaveLength(1);
			expect(result.warnings[0].path).toBe("root[1].source.anchor.kind");
		});
	});

	describe("unknown pure-enum values", () => {
		const rootObject = (result: { data: unknown }) =>
			(result.data as { root: Record<string, unknown>[] }).root[0];

		it("drops an unknown flat enum value and keeps valid siblings", () => {
			const result = strip(
				doc([
					rect("r1", {
						strokeDashType: "wavy",
						textAlign: "left",
						verticalAlign: "everywhere",
					}),
				]),
			);
			const stripped = rootObject(result);
			expect("strokeDashType" in stripped).toBe(false);
			expect("verticalAlign" in stripped).toBe(false);
			expect(stripped.textAlign).toBe("left");
			expect(result.warnings.map((w) => w.path)).toEqual([
				"root[0].strokeDashType",
				"root[0].verticalAlign",
			]);
			expect(result.warnings[0].id).toBe("r1");
		});

		it("drops unknown startArrow/endArrow and routing on a connector", () => {
			const result = strip(
				doc([
					rect("r1"),
					{
						...connector("c1", ownedRef("r1"), freeRef(5, 5)),
						startArrow: "harpoon",
						endArrow: "OpenArrow",
						routing: "curvy",
					},
				]),
			);
			const c = (result.data as { root: Record<string, unknown>[] }).root[1];
			expect("startArrow" in c).toBe(false);
			expect("routing" in c).toBe(false);
			expect(c.endArrow).toBe("OpenArrow");
		});

		it("drops an unknown enum value in a nested object (connector label)", () => {
			const result = strip(
				doc([
					rect("r1"),
					{
						...connector("c1", ownedRef("r1"), freeRef(5, 5)),
						label: { text: "hello", strokeDashType: "wavy" },
					},
				]),
			);
			const c = (result.data as { root: Record<string, unknown>[] }).root[1];
			const label = c.label as Record<string, unknown>;
			expect("strokeDashType" in label).toBe(false);
			expect(label.text).toBe("hello");
			expect(result.warnings[0].path).toBe("root[1].label.strokeDashType");
			expect(result.warnings[0].id).toBe("c1");
		});

		it("drops an unknown enum value inside a group child", () => {
			const result = strip(
				doc([group("g1", [rect("r1", { textAlign: "justify" })])]),
			);
			const g = rootObject(result);
			const child = (g.children as Record<string, unknown>[])[0];
			expect("textAlign" in child).toBe(false);
			expect(result.warnings[0].path).toBe("root[0].children[0].textAlign");
		});

		it("leaves meta alone: its keys are the host's, not enum fields", () => {
			const input = doc([
				rect("r1", {
					meta: { routing: "custom", nested: { textAlign: "justify" } },
				}),
			]);
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it("drops an unknown textLayout, leaving the text in the label layout", () => {
			const result = strip(
				doc([
					{
						id: "t1",
						type: "text",
						x: 0,
						y: 0,
						textLayout: "flow",
						width: 200,
					},
				]),
			);
			const stripped = rootObject(result);
			expect("textLayout" in stripped).toBe(false);
			// The width is inert without the mode, and stays as authored.
			expect(stripped.width).toBe(200);
			expect(result.warnings[0].path).toBe("root[0].textLayout");
		});

		it("keeps the block layout, which is a known mode", () => {
			const input = doc([
				{ id: "t1", type: "text", x: 0, y: 0, textLayout: "block", width: 200 },
			]);
			expect(strip(input).data).toBe(input);
		});

		it("drops an unknown textVerticalBasis, leaving the body on its region", () => {
			const result = strip(doc([rect("r1", { textVerticalBasis: "outline" })]));
			const stripped = rootObject(result);
			expect("textVerticalBasis" in stripped).toBe(false);
			expect(result.warnings[0].path).toBe("root[0].textVerticalBasis");
			expect(result.warnings[0].message).toContain('"outline"');
		});

		it("keeps the frame basis, which is a known one", () => {
			const input = doc([rect("r1", { textVerticalBasis: "frame" })]);
			expect(strip(input).data).toBe(input);
		});

		it("returns the input unchanged when every enum value is valid", () => {
			const input = doc([
				rect("r1", { strokeDashType: "dashed", textAlign: "center" }),
			]);
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it.each([
			["a number", 1],
			["null", null],
			["an object", {}],
		])(
			"keeps %s in a pure-enum field: corruption, not an unknown member",
			(_label, textAlign) => {
				const input = doc([rect("r1", { textAlign })]);
				const result = strip(input);
				expect(result.data).toBe(input);
				expect(result.warnings).toEqual([]);
			},
		);

		it("keeps a non-string value nested in a connector label", () => {
			const input = doc([
				rect("r1"),
				{
					...connector("c1", ownedRef("r1"), freeRef(5, 5)),
					label: { text: "hello", strokeDashType: 7 },
				},
			]);
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});
	});

	describe("the kind of a paragraph", () => {
		const page = (children: unknown[]) => ({
			id: "body",
			type: "page",
			children,
		});
		const paragraph = (id: string, over: Record<string, unknown> = {}) => ({
			id,
			type: "paragraph",
			...over,
		});

		it("drops a name it does not know, leaving the paragraph to read as body text", () => {
			const result = strip(
				doc([page([paragraph("p1", { kind: "callout", text: "a" })])]),
			);
			expect(result.data).toEqual(
				doc([page([paragraph("p1", { text: "a" })])]),
			);
			expect(result.warnings).toEqual([
				{
					path: "root[0].children[0].kind",
					message:
						'Unknown kind value "callout": the field was ignored and will be dropped on save.',
					severity: "warning",
					id: "p1",
				},
			]);
		});

		it("drops it beside another unknown value of the same paragraph, each with its warning", () => {
			const result = strip(
				doc([
					page([
						paragraph("p1", {
							kind: "callout",
							text: [{ text: "docs", link: "docs/setup.md" }],
						}),
					]),
				]),
			);
			expect(result.data).toEqual(
				doc([page([paragraph("p1", { text: [{ text: "docs" }] })])]),
			);
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].children[0].kind",
				"root[0].children[0].text[0].link",
			]);
		});

		it("keeps the kinds it knows, the one that is read anyway included, and a value that is no string", () => {
			const input = doc([
				page([
					paragraph("p1", { kind: "code" }),
					paragraph("p2", { kind: "body" }),
					paragraph("p3", { kind: 1 }),
				]),
			]);
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it("leaves the kind of any other type alone, which is that type's own", () => {
			const registryWithZone = createDocValidatorRegistry({
				plugins: [
					{
						id: "zones",
						objects: {
							zone: {
								features: { type: "zone", geometry: "rect" },
								validateDoc: () => [],
								extraKeys: ["kind"],
							},
						},
					},
				],
			});
			const input = doc([
				{ ...rect("z1", { kind: "availabilityZone" }), type: "zone" },
				rect("r1", { kind: "availabilityZone" }),
			]);
			const result = stripUnknownContent(input, registryWithZone);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});
	});

	describe("the link of a run", () => {
		it("drops a URL this build does not open, keeping the run and naming the object", () => {
			const result = strip(
				doc([
					rect("r1", {
						text: [
							{ text: "see " },
							{ text: "docs", link: "docs/setup.md", fontWeight: "bold" },
						],
					}),
				]),
			);
			expect(result.data).toEqual(
				doc([
					rect("r1", {
						text: [{ text: "see " }, { text: "docs", fontWeight: "bold" }],
					}),
				]),
			);
			expect(result.warnings).toEqual([
				{
					path: "root[0].text[1].link",
					message: expect.stringContaining("will be dropped on save"),
					severity: "warning",
					id: "r1",
				},
			]);
		});

		it("reaches a run in a connector label, in a row of a slot, and in a type's own list", () => {
			const linkedRun = { text: "docs", link: "javascript:alert(1)" };
			const result = strip(
				doc([
					rect("r1", { text: { rows: { text: [[linkedRun]] } } }),
					rect("r2", { cells: [[{ text: [linkedRun] }]] }),
					{
						...connector("c1", ownedRef("r1"), freeRef(5, 5)),
						label: { text: [linkedRun] },
					},
				]),
			);
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].text.rows.text[0][0].link",
				"root[1].cells[0][0].text[0].link",
				"root[2].label.text[0].link",
			]);
			expect(JSON.stringify(result.data)).not.toContain("javascript:");
		});

		it("says when the JSON schema cannot tell the link is one it does not open", () => {
			const result = strip(
				doc([
					rect("r1", {
						text: [
							{ text: "a", link: "https://<your-domain>/docs" },
							{ text: "b", link: "docs/setup.md" },
						],
					}),
				]),
			);
			expect(result.warnings.map(({ beyondSchema }) => beyondSchema)).toEqual([
				true,
				undefined,
			]);
		});

		it("takes a table's cell for a run, being an array element holding text", () => {
			const result = strip(
				doc([rect("r1", { cells: [[{ text: "docs", link: "a/b" }]] })]),
			);
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].cells[0][0].link",
			]);
		});

		it("judges a link no more often for being nested deeper", () => {
			const countReadsAtDepth = (depth: number): number => {
				let readCount = 0;
				const run = {
					text: "docs",
					get link() {
						readCount += 1;
						return "https://example.com";
					},
				};
				let nested: unknown = [run, { text: "more", link: "a/b" }];
				for (let level = 0; level < depth; level += 1) {
					nested = [nested];
				}
				strip(doc([rect("r1", { nested })]));
				return readCount;
			};
			expect(countReadsAtDepth(50)).toBe(countReadsAtDepth(1));
		});

		it("returns the input unchanged when every link is one it opens", () => {
			const input = doc([
				rect("r1", { text: [{ text: "docs", link: "https://example.com" }] }),
			]);
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it.each([
			["the node's own", { text: "docs", link: "docs/setup.md" }],
			["a slot's own", { text: { body: { text: "docs", link: "a/b" } } }],
			["one beside no text", { items: [{ link: "a/b" }] }],
			["one that is no string", { text: [{ text: "docs", link: 1 }] }],
			["one in meta", { meta: { refs: [{ text: "docs", link: "a/b" }] } }],
		])("leaves %s link alone", (_label, over) => {
			const input = doc([rect("r1", over)]);
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});
	});

	describe("what the parser makes of a value left in place", () => {
		const parser = createCanvasParser();

		it("opens a document whose link it does not open, with that one warning", () => {
			const result = parser.parse(
				JSON.stringify(
					doc([
						rect("r1", { text: [{ text: "docs", link: "docs/setup.md" }] }),
					]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind !== "ok") {
				return;
			}
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].text[0].link",
			]);
		});

		it("reports a non-string link as a structure error, not a warning", () => {
			const result = parser.parse(
				JSON.stringify(
					doc([rect("r1", { text: [{ text: "docs", link: 1 }] })]),
				),
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind !== "structure-error") {
				return;
			}
			expect(result.diagnostics.map(({ path }) => path)).toEqual([
				"root[0].text[0].link",
			]);
		});

		it("still reports a mark on the shape itself as a field it does not hold", () => {
			const result = parser.parse(
				JSON.stringify(
					doc([rect("r1", { text: "docs", highlight: "yellow" })]),
				),
			);
			expect(result.kind).toBe("ok");
			if (result.kind !== "ok") {
				return;
			}
			expect(result.warnings.map(({ path }) => path)).toEqual([
				"root[0].highlight",
			]);
		});

		it("reports a non-string textAlign as a structure error, not a warning", () => {
			const result = parser.parse(
				JSON.stringify(doc([rect("r1", { textAlign: 1 })])),
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind !== "structure-error") {
				return;
			}
			expect(result.diagnostics.map((d) => d.path)).toContain(
				"root[0].textAlign",
			);
		});

		it("reports a non-string view.open as a structure error", () => {
			const result = parser.parse(
				JSON.stringify({ version: 1, view: { open: 3 }, root: [rect("r1")] }),
			);
			expect(result.kind).toBe("structure-error");
			if (result.kind !== "structure-error") {
				return;
			}
			expect(result.diagnostics.map((d) => d.path)).toContain("view.open");
		});
	});

	describe("view.open", () => {
		it("drops an unknown open mode with a warning, keeping the rest of view", () => {
			const result = strip({
				version: 1,
				view: { padding: { top: 8 }, open: "fit-diagonal" },
				root: [rect("r1")],
			});
			const stripped = result.data as { view: Record<string, unknown> };
			expect("open" in stripped.view).toBe(false);
			expect(stripped.view.padding).toEqual({ top: 8 });
			expect(result.warnings).toHaveLength(1);
			expect(result.warnings[0].path).toBe("view.open");
			expect(result.warnings[0].message).toContain('"fit-diagonal"');
		});

		it("keeps a non-string open, which is corruption (left to validateViewDoc)", () => {
			const input = { version: 1, view: { open: 3 }, root: [] };
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it("returns the input unchanged for a known open mode", () => {
			const input = {
				version: 1,
				view: { open: "fit-width" },
				root: [rect("r1")],
			};
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it("keeps a view stripped of its open when a root object is also removed", () => {
			const result = strip({
				version: 1,
				view: { open: "nope" },
				root: [rect("r1"), idlessShape()],
			});
			expect((result.data as { view: object }).view).toEqual({});
			expect(rootIds(result.data)).toEqual(["r1"]);
			expect(result.warnings).toHaveLength(2);
		});
	});

	describe("view.scroll", () => {
		it("drops an unknown scroll mode with a warning, keeping the rest of view", () => {
			const result = strip({
				version: 1,
				view: { padding: { top: 8 }, open: "fit-width", scroll: "page" },
				root: [rect("r1")],
			});
			const stripped = result.data as { view: Record<string, unknown> };
			expect("scroll" in stripped.view).toBe(false);
			expect(stripped.view.open).toBe("fit-width");
			expect(stripped.view.padding).toEqual({ top: 8 });
			expect(result.warnings).toHaveLength(1);
			expect(result.warnings[0].path).toBe("view.scroll");
			expect(result.warnings[0].message).toContain('"page"');
		});

		it("keeps a non-string scroll, which is corruption (left to validateViewDoc)", () => {
			const input = { version: 1, view: { scroll: true }, root: [] };
			const result = strip(input);
			expect(result.data).toBe(input);
			expect(result.warnings).toEqual([]);
		});

		it.each(["content", "infinite"])(
			"returns the input unchanged for the known scroll mode %s",
			(scroll) => {
				const input = { version: 1, view: { scroll }, root: [rect("r1")] };
				const result = strip(input);
				expect(result.data).toBe(input);
				expect(result.warnings).toEqual([]);
			},
		);

		it("drops an unknown open and an unknown scroll in one pass", () => {
			const result = strip({
				version: 1,
				view: { open: "fit-diagonal", scroll: "page" },
				root: [rect("r1")],
			});
			expect((result.data as { view: object }).view).toEqual({});
			expect(result.warnings.map((warning) => warning.path)).toEqual([
				"view.open",
				"view.scroll",
			]);
		});
	});
});
