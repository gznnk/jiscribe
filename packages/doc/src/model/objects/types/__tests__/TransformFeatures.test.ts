import { describe, expect, it } from "vitest";

import { TRANSFORM_STYLE_KEYS } from "../../base/TransformDoc";
import type { ObjectFeatures } from "../ObjectFeatures";
import {
	collectTransformKeys,
	isUnresizableFrame,
	isUnturnableFrame,
	readTransformFeatures,
} from "../TransformFeatures";

describe("readTransformFeatures", () => {
	it.each([
		[true, true, true, true],
		[{ resize: true, turnAndFlip: true, aspectLock: true }, true, true, true],
		[{ resize: true, aspectLock: true }, true, false, true],
		[{ resize: true }, true, false, false],
		[{ turnAndFlip: true, aspectLock: true }, false, true, true],
		[{ aspectLock: true }, false, false, true],
		[{ turnAndFlip: true }, false, true, false],
		[{ resize: true, turnAndFlip: true }, true, true, false],
		[
			{ resize: false, turnAndFlip: false, aspectLock: false },
			false,
			false,
			false,
		],
		[{}, false, false, false],
		[false, false, false, false],
		[undefined, false, false, false],
	] as const)(
		"reads %j as resize %s, turnAndFlip %s, aspectLock %s",
		(transform, resize, turnAndFlip, aspectLock) => {
			expect(readTransformFeatures({ transform })).toEqual({
				resize,
				turnAndFlip,
				aspectLock,
			});
		},
	);

	it("hands back one frozen object per reading", () => {
		const all = readTransformFeatures({ transform: true });
		expect(
			readTransformFeatures({
				transform: { resize: true, turnAndFlip: true, aspectLock: true },
			}),
		).toBe(all);
		expect(Object.isFrozen(all)).toBe(true);
		expect(readTransformFeatures({ transform: {} })).toBe(
			readTransformFeatures({}),
		);
		expect(readTransformFeatures({ transform: { resize: true } })).toBe(
			readTransformFeatures({ transform: { resize: true, aspectLock: false } }),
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

	it("gives resize no field of its own", () => {
		expect(collectTransformKeys({ transform: { resize: true } })).toEqual([]);
		expect(
			collectTransformKeys({ transform: { resize: true, aspectLock: true } }),
		).toEqual(["lockAspectRatio"]);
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
					transform: { resize: true, aspectLock: true },
				}),
			).toBe(true);
			expect(isUnturnableFrame({ geometry, transform: true })).toBe(false);
		},
	);

	it.each(["poly", "none"] as const)(
		'never holds a geometry "%s" type, whatever it declares',
		(geometry: ObjectFeatures["geometry"]) => {
			expect(isUnturnableFrame({ geometry })).toBe(false);
		},
	);
});

describe("isUnresizableFrame", () => {
	it.each(["rect", "ellipse", "point"] as const)(
		'holds a geometry "%s" type without resize',
		(geometry) => {
			expect(isUnresizableFrame({ geometry })).toBe(true);
			expect(
				isUnresizableFrame({ geometry, transform: { turnAndFlip: true } }),
			).toBe(true);
			expect(
				isUnresizableFrame({ geometry, transform: { resize: true } }),
			).toBe(false);
			expect(isUnresizableFrame({ geometry, transform: true })).toBe(false);
		},
	);

	it.each(["poly", "none"] as const)(
		'never holds a geometry "%s" type, whatever it declares',
		(geometry: ObjectFeatures["geometry"]) => {
			expect(isUnresizableFrame({ geometry })).toBe(false);
			expect(isUnresizableFrame({ geometry, transform: {} })).toBe(false);
		},
	);
});
