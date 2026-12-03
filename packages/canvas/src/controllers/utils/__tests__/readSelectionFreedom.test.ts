import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { readSelectionFreedom } from "../readSelectionFreedom";

const FREE: ObjectFeatures = {
	type: "rect",
	geometry: "rect",
	transform: true,
};
const UNTURNED: ObjectFeatures = {
	type: "grid",
	geometry: "point",
	transform: "identity",
};

const leaf = (id: string, features: ObjectFeatures): ObjectState =>
	({ id, type: features.type, features }) as unknown as ObjectState;

const group = (id: string, childIds: string[]): ObjectState =>
	({ id, type: "group", childIds }) as unknown as ObjectState;

const objects: Record<string, ObjectState> = {
	"rect-1": leaf("rect-1", FREE),
	"rect-2": leaf("rect-2", FREE),
	"grid-1": leaf("grid-1", UNTURNED),
	"inner-1": group("inner-1", ["grid-1", "rect-2"]),
	"outer-1": group("outer-1", ["inner-1"]),
	"plain-1": group("plain-1", ["rect-1"]),
};

describe("readSelectionFreedom", () => {
	it("leaves a selection of free objects turnable and flippable", () => {
		expect(readSelectionFreedom(objects, ["rect-1", "rect-2"])).toEqual({
			rotate: true,
			flip: true,
		});
	});

	it("refuses both for a single object of a type never turned", () => {
		expect(readSelectionFreedom(objects, ["grid-1"])).toEqual({
			rotate: false,
			flip: false,
		});
	});

	it("refuses both for a multi-selection holding one", () => {
		expect(readSelectionFreedom(objects, ["rect-1", "grid-1"])).toEqual({
			rotate: false,
			flip: false,
		});
	});

	it("refuses both for a group holding one two levels down", () => {
		expect(readSelectionFreedom(objects, ["outer-1"])).toEqual({
			rotate: false,
			flip: false,
		});
	});

	it("leaves a group holding only free objects free", () => {
		expect(readSelectionFreedom(objects, ["plain-1"]).rotate).toBe(true);
	});

	it("reads an empty selection and an unknown id as free", () => {
		expect(readSelectionFreedom(objects, []).rotate).toBe(true);
		expect(readSelectionFreedom(objects, ["missing"]).rotate).toBe(true);
	});

	it("hands back the same object for the same answer, so a reader may memoize on it", () => {
		expect(readSelectionFreedom(objects, ["grid-1"])).toBe(
			readSelectionFreedom(objects, ["outer-1"]),
		);
		expect(readSelectionFreedom(objects, ["rect-1"])).toBe(
			readSelectionFreedom(objects, []),
		);
	});
});
