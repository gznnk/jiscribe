import { describe, expect, it } from "vitest";

import { TRANSFORM_STYLE_KEYS } from "../../base/TransformDoc";
import { collectTransformKeys, readTransformMode } from "../TransformMode";

describe("readTransformMode", () => {
	it.each([
		[true, "free"],
		["free", "free"],
		["identity", "identity"],
		[false, undefined],
		[undefined, undefined],
	] as const)("reads %s as %s", (transform, expected) => {
		expect(readTransformMode({ transform })).toBe(expected);
	});
});

describe("collectTransformKeys", () => {
	it("gives a free type every transform field", () => {
		expect(collectTransformKeys({ transform: "free" })).toBe(
			TRANSFORM_STYLE_KEYS,
		);
		expect(collectTransformKeys({ transform: true })).toBe(
			TRANSFORM_STYLE_KEYS,
		);
	});

	it("gives a type never turned the aspect lock alone", () => {
		expect(collectTransformKeys({ transform: "identity" })).toEqual([
			"lockAspectRatio",
		]);
	});

	it("gives a type without a transform none", () => {
		expect(collectTransformKeys({})).toEqual([]);
		expect(collectTransformKeys({ transform: false })).toEqual([]);
	});
});
