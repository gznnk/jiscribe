import type { TransformDoc } from "@jiscribe/doc/model/objects/base/TransformDoc";
import { describe, expect, expectTypeOf, it } from "vitest";

import {
	mapTransformDocToState,
	mapTransformStateToDoc,
} from "../TransformMapper";
import type { TransformState } from "../TransformState";

const FREE = { transform: true } as const;

describe("TransformMapper", () => {
	describe("mapTransformDocToState", () => {
		it("fills every unspecified field with its default", () => {
			const state = mapTransformDocToState({} as TransformDoc, FREE);

			expect(state).toEqual({
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				lockAspectRatio: false,
			});
		});

		it("converts flipX/flipY=true to scaleX/scaleY=-1", () => {
			const state = mapTransformDocToState(
				{
					flipX: true,
					flipY: true,
				} as TransformDoc,
				FREE,
			);

			expect(state.scaleX).toBe(-1);
			expect(state.scaleY).toBe(-1);
		});

		it("preserves rotation and lockAspectRatio", () => {
			const state = mapTransformDocToState(
				{
					rotation: 45,
					lockAspectRatio: true,
				} as TransformDoc,
				FREE,
			);

			expect(state.rotation).toBe(45);
			expect(state.lockAspectRatio).toBe(true);
		});
	});

	describe("mapTransformStateToDoc", () => {
		it("leaves out the keys of every field at its default", () => {
			const doc = mapTransformStateToDoc(
				{
					rotation: 0,
					scaleX: 1,
					scaleY: 1,
					lockAspectRatio: false,
				},
				FREE,
			);

			expect(Object.keys(doc)).toEqual([]);
		});

		it("converts negative scaleX/scaleY to flipX/flipY=true", () => {
			const doc = mapTransformStateToDoc(
				{
					rotation: 90,
					scaleX: -1,
					scaleY: -1,
				} as TransformState,
				FREE,
			);

			expect(doc.rotation).toBe(90);
			expect(doc.flipX).toBe(true);
			expect(doc.flipY).toBe(true);
		});

		it("rounds rotation to the persisted precision", () => {
			const doc = mapTransformStateToDoc(
				{
					rotation: 10 / 3,
					scaleX: 1,
					scaleY: 1,
				} as TransformState,
				FREE,
			);

			expect(doc.rotation).toBe(3.333);
		});

		it("drops a rotation that is only float noise away from upright", () => {
			const doc = mapTransformStateToDoc(
				{
					rotation: 1e-9,
					scaleX: 1,
					scaleY: 1,
				} as TransformState,
				FREE,
			);

			expect("rotation" in doc).toBe(false);
		});

		it("preserves lockAspectRatio", () => {
			const doc = mapTransformStateToDoc(
				{
					rotation: 0,
					scaleX: 1,
					scaleY: 1,
					lockAspectRatio: true,
				} as TransformState,
				FREE,
			);

			expect(doc.lockAspectRatio).toBe(true);
		});
	});

	describe("round-trip", () => {
		it("preserves rotation and flip through Doc→State→Doc", () => {
			const src: TransformDoc = {
				rotation: 30,
				flipX: true,
				lockAspectRatio: true,
			} as TransformDoc;

			const restored = mapTransformStateToDoc(
				mapTransformDocToState(src, FREE),
				FREE,
			);

			expect(restored.rotation).toBe(30);
			expect(restored.flipX).toBe(true);
			expect(restored.flipY).toBeUndefined();
			expect(restored.lockAspectRatio).toBe(true);
		});
	});

	describe("per flag", () => {
		const turned = {
			rotation: 180,
			flipX: true,
			flipY: true,
			lockAspectRatio: true,
		} as TransformDoc;
		const ASPECT_LOCK = { transform: { aspectLock: true } } as const;
		const TURN_AND_FLIP = { transform: { turnAndFlip: true } } as const;

		it("maps the aspect lock alone for aspectLock, reading no turn or flip", () => {
			expect(mapTransformDocToState(turned, ASPECT_LOCK)).toEqual({
				lockAspectRatio: true,
			});
		});

		it("maps the turn and flips alone for turnAndFlip", () => {
			expect(mapTransformDocToState(turned, TURN_AND_FLIP)).toEqual({
				rotation: 180,
				scaleX: -1,
				scaleY: -1,
			});
		});

		it("maps nothing for a type declaring neither", () => {
			expect(mapTransformDocToState(turned, {})).toEqual({});
			expect(mapTransformDocToState(turned, { transform: {} })).toEqual({});
		});

		it("takes a doc and state whose type has no transform field, for a resize-only type", () => {
			// The table's case: its doc and state types declare none of the fields.
			const RESIZE_ONLY = { transform: { resize: true } } as const;
			const resizeOnlyDoc: { id: string; width: number } = {
				id: "a",
				width: 10,
			};
			const state = mapTransformDocToState(resizeOnlyDoc, RESIZE_ONLY);
			expectTypeOf(state).toEqualTypeOf<object>();
			expect(state).toEqual({});
			expect(mapTransformStateToDoc(resizeOnlyDoc, RESIZE_ONLY)).toEqual({});
		});

		it("refuses a doc or state carrying a transform field under another type", () => {
			const conflicting = { id: "a", rotation: "90" };
			// @ts-expect-error rotation must be a number
			mapTransformDocToState(conflicting, FREE);
			// @ts-expect-error rotation must be a number
			mapTransformStateToDoc(conflicting, FREE);
		});

		it("writes back the aspect lock alone for aspectLock, even from a turned state", () => {
			expect(
				mapTransformStateToDoc(
					{ rotation: 90, scaleX: -1, scaleY: -1, lockAspectRatio: true },
					ASPECT_LOCK,
				),
			).toEqual({ lockAspectRatio: true });
			expect(mapTransformStateToDoc({}, ASPECT_LOCK)).toEqual({});
		});

		it("writes back the turn and flips alone for turnAndFlip", () => {
			expect(
				mapTransformStateToDoc(
					{ rotation: 90, scaleX: -1, scaleY: 1, lockAspectRatio: true },
					TURN_AND_FLIP,
				),
			).toEqual({ rotation: 90, flipX: true });
		});
	});
});
