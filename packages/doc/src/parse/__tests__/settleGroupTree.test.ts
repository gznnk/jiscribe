import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import { createDocValidatorRegistry } from "../../registries/ObjectDocValidatorRegistry";
import { settleGroupTree } from "../settleGroupTree";

const registry = createDocValidatorRegistry();

const rect = (id: string) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
});
const group = (id: string, children: unknown[]) => ({
	id,
	type: "group",
	children,
});
const doc = (root: unknown[]) => ({ version: 1, root }) as CanvasDoc;

describe("settleGroupTree", () => {
	it("returns the very same document when every group holds two or more", () => {
		const input = doc([
			group("g1", [rect("r1"), group("g2", [rect("r2"), rect("r3")])]),
		]);
		const result = settleGroupTree(input, registry);
		expect(result.doc).toBe(input);
		expect(result.warnings).toEqual([]);
	});

	it("leaves its input untouched when it settles something", () => {
		const input = doc([group("g1", [rect("r1")])]);
		const before = structuredClone(input);
		settleGroupTree(input, registry);
		expect(input).toEqual(before);
	});

	it("dissolves an inner group and keeps the outer one, still holding two", () => {
		const result = settleGroupTree(
			doc([group("g1", [rect("r1"), group("g2", [rect("r2")])])]),
			registry,
		);
		expect(result.doc.root).toEqual([group("g1", [rect("r1"), rect("r2")])]);
		expect(result.warnings.map((warning) => warning.id)).toEqual(["g2"]);
	});

	it("follows a chain three deep, innermost first", () => {
		const result = settleGroupTree(
			doc([group("g1", [group("g2", [group("g3", [rect("r1")])])])]),
			registry,
		);
		expect(result.doc.root).toEqual([rect("r1")]);
		expect(
			result.warnings.map((warning) => [warning.id, warning.path]),
		).toEqual([
			["g3", "root[0].children[0].children[0]"],
			["g2", "root[0].children[0]"],
			["g1", "root[0]"],
		]);
	});

	it("counts a member of an unknown type, so a group holding one besides a shape stays", () => {
		const input = doc([
			group("g1", [rect("r1"), { id: "u1", type: "hexagram" }]),
		]);
		expect(settleGroupTree(input, registry).doc).toBe(input);
	});

	it("does not look inside an object of an unknown type", () => {
		const input = doc([
			{ id: "u1", type: "hexagram", children: [group("g1", [])] },
		]);
		expect(settleGroupTree(input, registry).doc).toBe(input);
	});
});
