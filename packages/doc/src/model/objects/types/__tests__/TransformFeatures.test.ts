import { describe, expect, it } from "vitest";

import { TRANSFORM_STYLE_KEYS } from "../../base/TransformDoc";
import type { ObjectFeatures } from "../ObjectFeatures";
import {
	collectTransformKeys,
	isUnturnableFrame,
	readTransformFeatures,
} from "../TransformFeatures";

describe("readTransformFeatures", () => {
	it.each([
		[true, true, true],
		[{ turnAndFlip: true, aspectLock: true }, true, true],
		[{ aspectLock: true }, false, true],
		[{ turnAndFlip: true }, true, false],
		[{ turnAndFlip: false, aspectLock: false }, false, false],
		[{}, false, false],
		[false, false, false],
		[undefined, false, false],
	] as const)(
		"reads %j as turnAndFlip %s, aspectLock %s",
		(transform, turnAndFlip, aspectLock) => {
			expect(readTransformFeatures({ transform })).toEqual({
				turnAndFlip,
				aspectLock,
			});
		},
	);

	it("hands back one frozen object per reading", () => {
		const all = readTransformFeatures({ transform: true });
		expect(
			readTransformFeatures({
				transform: { turnAndFlip: true, aspectLock: true },
			}),
		).toBe(all);
		expect(Object.isFrozen(all)).toBe(true);
		expect(readTransformFeatures({ transform: {} })).toBe(
			readTransformFeatures({}),
		);
		expect(readTransformFeatures({ transform: { turnAndFlip: true } })).toBe(
			readTransformFeatures({
				transform: { turnAndFlip: true, aspectLock: false },
			}),
		);
	});
});

describe("collectTransformKeys", () => {
	it("gives each flag its fields", () => {
		expect(collectTransformKeys({ transform: true })).toBe(
			TRANSFORM_STYLE_KEYS,
		);
		expect(collectTransformKeys({ transform: { turnAndFlip: true } })).toEqual([
			"rotation",
			"flipX",
			"flipY",
		]);
		expect(collectTransformKeys({ transform: { aspectLock: true } })).toEqual([
			"lockAspectRatio",
		]);
	});

	it("gives a type declaring neither none", () => {
		expect(collectTransformKeys({})).toEqual([]);
		expect(collectTransformKeys({ transform: false })).toEqual([]);
		expect(collectTransformKeys({ transform: {} })).toEqual([]);
	});
});

describe("isUnturnableFrame", () => {
	it.each(["rect", "ellipse", "point"] as const)(
		'holds a geometry "%s" type without turnAndFlip',
		(geometry) => {
			expect(isUnturnableFrame({ geometry })).toBe(true);
			expect(
				isUnturnableFrame({
					geometry,
					transform: { aspectLock: true },
				}),
			).toBe(true);
			expect(isUnturnableFrame({ geometry, transform: true })).toBe(false);
		},
	);

	it.each(["poly", "route", "none"] as const)(
		'never holds a geometry "%s" type, whatever it declares',
		(geometry: ObjectFeatures["geometry"]) => {
			expect(isUnturnableFrame({ geometry })).toBe(false);
		},
	);
});
