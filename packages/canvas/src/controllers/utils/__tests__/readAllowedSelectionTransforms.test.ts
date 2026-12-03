import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { readAllowedSelectionTransforms } from "../readAllowedSelectionTransforms";

const FREE: ObjectFeatures = {
	type: "rect",
	geometry: "rect",
	transform: true,
};
const UNTURNED: ObjectFeatures = {
	type: "grid",
	geometry: "point",
};

/** A poly type declares no transform, and still turns: it is no frame. */
const POLY: ObjectFeatures = { type: "polyline", geometry: "poly" };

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
	"poly-1": leaf("poly-1", POLY),
	"poly-group-1": group("poly-group-1", ["poly-1", "rect-1"]),
};

describe("readAllowedSelectionTransforms", () => {
	it("leaves a selection of free objects turnable and flippable", () => {
		expect(
			readAllowedSelectionTransforms(objects, ["rect-1", "rect-2"]),
		).toEqual({
			turnAndFlip: true,
		});
	});

	it("refuses both for a single object of a type never turned", () => {
		expect(readAllowedSelectionTransforms(objects, ["grid-1"])).toEqual({
			turnAndFlip: false,
		});
	});

	it("refuses both for a multi-selection holding one", () => {
		expect(
			readAllowedSelectionTransforms(objects, ["rect-1", "grid-1"]),
		).toEqual({
			turnAndFlip: false,
		});
	});

	it("refuses both for a group holding one two levels down", () => {
		expect(readAllowedSelectionTransforms(objects, ["outer-1"])).toEqual({
			turnAndFlip: false,
		});
	});

	it("leaves a group holding only free objects free", () => {
		expect(
			readAllowedSelectionTransforms(objects, ["plain-1"]).turnAndFlip,
		).toBe(true);
	});

	it("leaves a poly type declaring no transform, and a group holding one, turnable", () => {
		expect(readAllowedSelectionTransforms(objects, ["poly-1"])).toEqual({
			turnAndFlip: true,
		});
		expect(readAllowedSelectionTransforms(objects, ["poly-group-1"])).toEqual({
			turnAndFlip: true,
		});
	});

	it("reads an empty selection and an unknown id as free", () => {
		expect(readAllowedSelectionTransforms(objects, []).turnAndFlip).toBe(true);
		expect(
			readAllowedSelectionTransforms(objects, ["missing"]).turnAndFlip,
		).toBe(true);
	});

	it("hands back the same object for the same answer, so a reader may memoize on it", () => {
		expect(readAllowedSelectionTransforms(objects, ["grid-1"])).toBe(
			readAllowedSelectionTransforms(objects, ["outer-1"]),
		);
		expect(readAllowedSelectionTransforms(objects, ["rect-1"])).toBe(
			readAllowedSelectionTransforms(objects, []),
		);
	});
});
