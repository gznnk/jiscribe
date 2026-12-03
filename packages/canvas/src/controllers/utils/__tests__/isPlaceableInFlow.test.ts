import { describe, expect, it } from "vitest";

import type { ObjectMapperRegistry } from "../../../states/registry/ObjectMapperRegistry";
import { isPlaceableInFlow, isSubtreePlaceable } from "../isPlaceableInFlow";

const shape = (id: string, type: string, parentId?: string) => ({
	id,
	type,
	parentId,
});
const parent = (
	id: string,
	type: string,
	childIds: string[],
	parentId?: string,
) => ({ ...shape(id, type, parentId), childIds });

/** Declares the one type whose body is source drawn; every other type has none. */
const objectMapper = {
	getFeatures: (type: string) =>
		type === "source-shape" ? { text: "source" } : undefined,
} as unknown as ObjectMapperRegistry;

const objects = {
	r1: shape("r1", "rect"),
	s1: shape("s1", "source-shape"),
	g1: parent("g1", "group", ["s2", "r2"]),
	s2: shape("s2", "source-shape", "g1"),
	r2: shape("r2", "rect", "g1"),
	g2: parent("g2", "group", ["r3"]),
	r3: shape("r3", "rect", "g2"),
	f1: parent("f1", "flow", ["r4"]),
	r4: shape("r4", "rect", "f1"),
	f2: parent("f2", "flow", ["g3"]),
	g3: parent("g3", "group", ["s3"], "f2"),
	s3: shape("s3", "source-shape", "g3"),
	g4: parent("g4", "group", ["f3"]),
	f3: parent("f3", "flow", [], "g4"),
};

describe("isPlaceableInFlow", () => {
	it.each([
		["a shape", "r1", true],
		["a group of shapes", "g2", true],
		["a shape inside a group holding a source-drawn one", "r2", true],
		["a source-drawn shape", "s1", false],
		["a group holding a source-drawn shape", "g1", false],
		["a flow", "f1", false],
	])("answers for %s", (_name, id, expected) => {
		expect(isPlaceableInFlow(objects, id, objectMapper)).toBe(expected);
	});
});

describe("isSubtreePlaceable", () => {
	const isPlaceableAtRoot = (id: string) =>
		isSubtreePlaceable(objects, id, true, false, objectMapper);

	it("takes a source-drawn shape outside every flow", () => {
		expect(isPlaceableAtRoot("s1")).toBe(true);
		expect(isPlaceableAtRoot("g1")).toBe(true);
	});

	it("takes a flow at the root, and none below a parent", () => {
		expect(isPlaceableAtRoot("f1")).toBe(true);
		expect(isPlaceableAtRoot("g4")).toBe(false);
	});

	it("refuses a source-drawn shape at any depth under a flow", () => {
		expect(isPlaceableAtRoot("f2")).toBe(false);
	});
});
