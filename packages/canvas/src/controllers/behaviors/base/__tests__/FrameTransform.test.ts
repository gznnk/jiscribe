import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import type { TransformedFrame } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { transformFrameByGroup } from "../FrameTransform";

const makeGroup = (overrides: Partial<GroupState>): GroupState =>
	({
		id: "group-1",
		type: "group",
		cx: 100,
		cy: 100,
		width: 200,
		height: 200,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		childIds: [],
		...overrides,
	}) as unknown as GroupState;

const makeFrame = (
	overrides?: Partial<TransformedFrame>,
): TransformedFrame => ({
	cx: 100,
	cy: 100,
	width: 50,
	height: 50,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
	...overrides,
});

describe("transformFrameByGroup", () => {
	describe("normal cases", () => {
		it("when the group is scaled 2x, the child object's size also doubles", () => {
			const startGroup = makeGroup({
				cx: 100,
				cy: 100,
				width: 100,
				height: 100,
			});
			const endGroup = makeGroup({ cx: 100, cy: 100, width: 200, height: 200 });
			const frame = makeFrame({ cx: 100, cy: 100, width: 50, height: 50 });

			const result = transformFrameByGroup(frame, startGroup, endGroup);

			expect(result.width).toBe(100);
			expect(result.height).toBe(100);
		});

		it("when only the group's width changes to 2x, the child object's width also doubles", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 100 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 200, height: 100 });
			const frame = makeFrame({ cx: 0, cy: 0, width: 50, height: 50 });

			const result = transformFrameByGroup(frame, startGroup, endGroup);

			expect(result.width).toBe(100);
			expect(result.height).toBe(50);
		});
	});

	describe("division-by-zero guard (issue #12)", () => {
		it("when startGroup's width is 0, treats groupScaleX as 1 rather than NaN/Infinity", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 0, height: 100 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 50, height: 100 });
			const frame = makeFrame({ cx: 0, cy: 0, width: 50, height: 50 });

			const result = transformFrameByGroup(frame, startGroup, endGroup);

			expect(Number.isFinite(result.cx)).toBe(true);
			expect(Number.isFinite(result.cy)).toBe(true);
			expect(Number.isFinite(result.width)).toBe(true);
			expect(Number.isFinite(result.height)).toBe(true);
		});

		it("when startGroup's height is 0, treats groupScaleY as 1 rather than NaN/Infinity", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 0 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 50 });
			const frame = makeFrame({ cx: 0, cy: 0, width: 50, height: 50 });

			const result = transformFrameByGroup(frame, startGroup, endGroup);

			expect(Number.isFinite(result.cx)).toBe(true);
			expect(Number.isFinite(result.cy)).toBe(true);
			expect(Number.isFinite(result.width)).toBe(true);
			expect(Number.isFinite(result.height)).toBe(true);
		});

		it("when both startGroup's width and height are 0, all values are finite numbers", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 0, height: 0 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 50, height: 50 });
			const frame = makeFrame({ cx: 0, cy: 0, width: 50, height: 50 });

			const result = transformFrameByGroup(frame, startGroup, endGroup);

			expect(Number.isFinite(result.cx)).toBe(true);
			expect(Number.isFinite(result.cy)).toBe(true);
			expect(Number.isFinite(result.width)).toBe(true);
			expect(Number.isFinite(result.height)).toBe(true);
		});
	});

	describe("a state of a frame type without resize", () => {
		/** A frame of a type declaring `transform` as given, at (100, 100), 50 square. */
		const makeTypedFrame = (transform: ObjectFeatures["transform"]) => ({
			...makeFrame(),
			features: { type: "tile", geometry: "rect", transform } as ObjectFeatures,
		});

		it("keeps its size and has its centre placed by the scale", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 100 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 200, height: 300 });

			const result = transformFrameByGroup(
				makeTypedFrame({ turnAndFlip: true }),
				startGroup,
				endGroup,
			);

			expect(result).toMatchObject({
				cx: 200,
				cy: 300,
				width: 50,
				height: 50,
			});
		});

		it("is flipped by a group resized through zero when it declares turnAndFlip", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 100 });
			const endGroup = makeGroup({
				cx: 0,
				cy: 0,
				width: 100,
				height: 100,
				scaleX: -1,
			});

			const result = transformFrameByGroup(
				makeTypedFrame({ turnAndFlip: true }),
				startGroup,
				endGroup,
			);

			expect(result).toMatchObject({ width: 50, height: 50, scaleX: -1 });
		});

		it("is scaled as before once its type declares resize", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 100 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 200, height: 300 });

			const result = transformFrameByGroup(
				makeTypedFrame({ resize: true, turnAndFlip: true }),
				startGroup,
				endGroup,
			);

			expect(result).toMatchObject({ width: 100, height: 150 });
		});
	});
});
