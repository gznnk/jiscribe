import { describe, expect, it } from "vitest";

import type { ObjectFeatures } from "../../../model/objects/types/ObjectFeatures";
import {
	IDENTITY_TRANSFORM,
	readFrameTransform,
	readTransformedFrame,
} from "../readTransformedFrame";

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

	it("hands back a type without turnAndFlip itself when it already reads unturned", () => {
		const declared = features({ aspectLock: true });
		const unturned = {
			...frame,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			features: declared,
		};
		const bare = { ...frame, features: declared };

		expect(readTransformedFrame(unturned)).toBe(unturned);
		expect(readTransformedFrame(bare)).not.toBe(bare);
		expect(readTransformedFrame(bare)).not.toBe(readTransformedFrame(bare));
		const read = readTransformedFrame(bare);
		expect(readTransformedFrame(read!)).toBe(read);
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

describe("readFrameTransform", () => {
	it("hands back a turned type's value itself when it carries all three fields", () => {
		const state = {
			...frame,
			rotation: 30,
			scaleX: -1,
			scaleY: 1,
			features: features(true),
		};

		expect(readFrameTransform(state)).toBe(state);
	});

	it("reads a type without turnAndFlip as the shared identity, stray fields ignored", () => {
		const state = {
			...frame,
			rotation: 30,
			scaleX: -1,
			scaleY: -1,
			features: features({ aspectLock: true }),
		};

		expect(readFrameTransform(state)).toBe(IDENTITY_TRANSFORM);
	});

	it("reads a value without features by the fields it carries", () => {
		const bare = { ...frame, rotation: 45, scaleX: -1, scaleY: 1 };

		expect(readFrameTransform(bare)).toBe(bare);
	});

	it("reads a value carrying none of the three fields as the shared identity", () => {
		expect(readFrameTransform({ ...frame })).toBe(IDENTITY_TRANSFORM);
		expect(readFrameTransform({ ...frame, features: features(true) })).toBe(
			IDENTITY_TRANSFORM,
		);
	});

	it("fills in what a value leaves out of the three, at rotation 0 / scale 1", () => {
		expect(
			readFrameTransform({ ...frame, scaleX: -1, features: features(true) }),
		).toEqual({ rotation: 0, scaleX: -1, scaleY: 1 });
	});
});
