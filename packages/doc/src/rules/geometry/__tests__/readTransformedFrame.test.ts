import { describe, expect, it } from "vitest";

import type { ObjectFeatures } from "../../../model/objects/types/ObjectFeatures";
import { readTransformedFrame } from "../readTransformedFrame";

const frame = { cx: 50, cy: 30, width: 100, height: 60 };

const features = (
	transform: ObjectFeatures["transform"],
): Pick<ObjectFeatures, "geometry" | "transform"> => ({
	geometry: "ellipse",
	transform,
});

describe("readTransformedFrame", () => {
	it("answers null for a value that is not a frame", () => {
		expect(readTransformedFrame({ points: [] })).toBeNull();
		expect(
			readTransformedFrame({ cx: 0, cy: 0, features: features(true) }),
		).toBeNull();
	});

	it("hands back a turned type's value itself when it carries all three fields", () => {
		const state = {
			...frame,
			rotation: 30,
			scaleX: -1,
			scaleY: 1,
			features: features(true),
		};

		expect(readTransformedFrame(state)).toBe(state);
	});

	it("fills in what a turned type's value leaves out, at rotation 0 / scale 1", () => {
		const state = { ...frame, rotation: 30, features: features(true) };

		expect(readTransformedFrame(state)).toEqual({
			...state,
			scaleX: 1,
			scaleY: 1,
		});
	});

	it("reads a type without turnAndFlip unturned, stray fields and all, keeping its features", () => {
		const declared = features({ aspectLock: true });
		const state = {
			...frame,
			rotation: 30,
			scaleX: -1,
			scaleY: -1,
			lockAspectRatio: true,
			features: declared,
		};

		expect(readTransformedFrame(state)).toEqual({
			...frame,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			lockAspectRatio: true,
			features: declared,
		});
	});

	it("hands back the same copy for every read of the same value", () => {
		const unturned = { ...frame, features: features({ aspectLock: true }) };
		const partial = { ...frame, rotation: 30 };

		expect(readTransformedFrame(unturned)).toBe(readTransformedFrame(unturned));
		expect(readTransformedFrame(partial)).toBe(readTransformedFrame(partial));
		expect(readTransformedFrame(unturned)).not.toBe(
			readTransformedFrame({ ...unturned }),
		);
	});

	it("reads a value without features by the fields it carries", () => {
		const turned = { ...frame, rotation: 45, scaleX: 1, scaleY: -1 } as const;

		expect(readTransformedFrame(turned)).toBe(turned);
		expect(readTransformedFrame(frame)).toEqual({
			...frame,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
		});
	});
});
