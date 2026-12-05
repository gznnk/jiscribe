import { describe, expect, it } from "vitest";

import { builtinObjectDocDefinitions } from "../../definitions/builtin/builtinObjectDocDefinitions";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { sourceBodyDefinition } from "../../ops/__tests__/support/pluginFixtures";
import { createCanvasParser } from "../createCanvasParser";

const parser = createCanvasParser({
	plugins: [
		{ id: "source-card", objects: { "source-card": sourceBodyDefinition } },
	],
});

const parse = (root: unknown[]) =>
	parser.parse(`${JSON.stringify({ version: 1, root }, null, "\t")}\n`);

const errorsOf = (root: unknown[]): SemanticDiagnostic[] => {
	const result = parse(root);
	if (result.kind === "ok") {
		return [];
	}
	expect(result.kind).not.toBe("syntax-error");
	return "diagnostics" in result
		? result.diagnostics.filter(({ severity }) => severity === "error")
		: [];
};

const rect = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	...over,
});
const flow = (id: string, children: unknown[]) => ({
	id,
	type: "flow",
	x: 0,
	y: 0,
	width: 400,
	children,
});
const group = (id: string, children: unknown[]) => ({
	id,
	type: "group",
	children,
});
const figure = (
	id: string,
	children: unknown[],
	over: Record<string, unknown> = {},
) => ({
	id,
	type: "figure",
	x: 0,
	y: 0,
	width: 352,
	height: 240,
	children,
	...over,
});
const sourceCard = (id: string) => ({
	id,
	type: "source-card",
	x: 0,
	y: 0,
	width: 100,
	height: 50,
	text: "# Title",
});

const text = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "text",
	x: 0,
	y: 0,
	text: "A paragraph.",
	...over,
});

describe("parsing a flow", () => {
	it("accepts a flow at the root holding texts and figures, an empty one included", () => {
		expect(
			parse([
				flow("f1", [text("t1"), figure("fig1", [rect("r1")]), text("t2")]),
				flow("f2", []),
			]).kind,
		).toBe("ok");
	});

	it("says nothing about children placed nowhere near where the flow stacks them", () => {
		const result = parse([
			flow("f1", [
				text("t1", { x: -9999.123, y: 123456 }),
				figure("fig1", [], { x: 7, y: -3 }),
			]),
		]);

		expect(result.kind).toBe("ok");
		expect(result.kind === "ok" && result.warnings).toEqual([]);
	});

	it("refuses a flow inside a group or inside another flow", () => {
		expect(
			errorsOf([group("g1", [flow("f1", []), rect("r1")])]).map(
				({ path }) => path,
			),
		).toEqual(["root[0].children[0]"]);
		expect(
			errorsOf([flow("f1", [flow("f2", [])])]).map(({ path }) => path),
		).toEqual(["root[0].children[0]", "root[0].children[0]"]);
	});

	it("refuses any child but a text or a figure, saying to put it in a figure", () => {
		const errors = errorsOf([
			flow("f1", [
				text("t1"),
				rect("r1"),
				group("g1", [rect("r2"), rect("r3")]),
				sourceCard("s1"),
			]),
		]);

		expect(errors.map(({ path }) => path)).toEqual([
			"root[0].children[1]",
			"root[0].children[2]",
			"root[0].children[3]",
		]);
		expect(errors[0].message).toMatch(
			/holds only text and figure: put it in a figure/,
		);
	});

	it("refuses a child of a type the definitions do not know", () => {
		expect(
			errorsOf([flow("f1", [{ id: "h1", type: "hexagram", x: 0, y: 0 }])]).map(
				({ path }) => path,
			),
		).toEqual(["root[0].children[0]"]);
	});

	it("accepts a type drawn from source outside a flow", () => {
		expect(
			parse([sourceCard("s1"), group("g0", [rect("r0"), sourceCard("s2")])])
				.kind,
		).toBe("ok");
	});

	it("refuses a connector among a flow's children", () => {
		const errors = errorsOf([
			flow("f1", [
				text("t1"),
				{
					id: "c1",
					type: "connector",
					points: [],
					source: { owner: { id: "t1" }, anchor: { kind: "center" } },
					target: { x: 100, y: 100 },
				},
			]),
		]);

		expect(errors.map(({ path }) => path)).toContain("root[0].children[1]");
	});

	it("keeps a flow as an opaque object where the definitions do not register it", () => {
		const { flow: _flow, ...withoutFlow } = builtinObjectDocDefinitions;
		const opaqueParser = createCanvasParser({ presetDefinitions: withoutFlow });
		const source = flow("f1", [flow("f2", []), sourceCard("s1")]);

		const result = opaqueParser.parse(
			`${JSON.stringify({ version: 1, root: [source] })}\n`,
		);

		expect(result.kind).toBe("ok");
		expect(result.kind === "ok" && result.doc.root).toEqual([source]);
	});
});

describe("parsing a figure", () => {
	it("accepts a figure directly in a flow, an empty one and one holding a group included", () => {
		expect(
			parse([
				flow("f1", [
					figure("fig1", []),
					figure("fig2", [rect("r1"), group("g1", [rect("r2"), rect("r3")])]),
				]),
			]).kind,
		).toBe("ok");
	});

	it("refuses a figure at the root, in a group, or in a figure", () => {
		expect(errorsOf([figure("fig1", [])]).map(({ path }) => path)).toEqual([
			"root[0]",
		]);
		expect(
			errorsOf([group("g1", [figure("fig1", []), rect("r1")])]).map(
				({ path }) => path,
			),
		).toEqual(["root[0].children[0]"]);
		expect(
			errorsOf([flow("f1", [figure("fig1", [figure("fig2", [])])])]).map(
				({ path }) => path,
			),
		).toEqual(["root[0].children[0].children[0]"]);
		expect(
			errorsOf([
				flow("f1", [
					figure("fig0", [group("g1", [figure("fig1", []), rect("r1")])]),
				]),
			]).map(({ path }) => path),
		).toEqual(["root[0].children[0].children[0].children[0]"]);
	});

	it("refuses a flow in a figure", () => {
		expect(
			errorsOf([flow("f1", [figure("fig1", [flow("f2", [])])])]).map(
				({ path }) => path,
			),
		).toEqual(["root[0].children[0].children[0]"]);
	});

	it("refuses a height below the minimum", () => {
		expect(
			errorsOf([flow("f1", [figure("fig1", [], { height: 39 })])]).map(
				({ path }) => path,
			),
		).toEqual(["root[0].children[0].height"]);
		expect(parse([flow("f1", [figure("fig1", [], { height: 40 })])]).kind).toBe(
			"ok",
		);
	});

	it("accepts a type drawn from source inside a figure, at any depth", () => {
		expect(
			parse([
				flow("f1", [
					figure("fig1", [
						sourceCard("s1"),
						group("g1", [rect("r1"), sourceCard("s2")]),
					]),
				]),
			]).kind,
		).toBe("ok");
	});
});
