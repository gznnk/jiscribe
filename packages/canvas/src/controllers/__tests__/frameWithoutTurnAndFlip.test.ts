import { createFrameObjectFactory } from "@jiscribe/doc";
import type { CanvasDoc, ObjectFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { CanvasPlugin } from "../../plugin/CanvasPlugin";
import { defineObject } from "../../plugin/ObjectTypeDefinition";
import { createFrameMapper } from "../../states/objects/base/FrameMapper";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { createFrameStateValidator } from "../../states/objects/utils/createFrameStateValidator";
import { createFrameBehavior } from "../behaviors/base/FrameController";
import type { CanvasControllerState } from "../CanvasTypes";
import { createCanvasReducer } from "../reducer/canvasReducer";
import { createInitialControllerState } from "../reducer/createInitialControllerState";
import { createCanvasRegistries } from "../registries/createCanvasRegistries";
import { selectionOf } from "../selection/__tests__/support/selectionOf";
import { resolveTransformHandles } from "../ui/controls/ObjectTransformHandlesRegistry";
import { calcContentBounds } from "../utils/extent/calcContentBounds";
import { calcObjectBoundingBox } from "../utils/extent/calcObjectBoundingBox";
import { collectObjectPoints } from "../utils/extent/collectObjectPoints";

/**
 * A frame type spelling `transform` in the object form with no flag set, built
 * from the shared frame helpers the way a plugin builds one: its state carries
 * no rotation or flip, and every geometry reader takes it as an unturned frame
 * (readTransformedFrame).
 */
const PLAIN_FEATURES = {
	type: "plain",
	geometry: "rect",
	transform: {},
	connectable: true,
} as const satisfies ObjectFeatures;

/** A frame type declaring no transform at all: resized and moved, never turned. */
const FIXED_FEATURES = {
	type: "fixed",
	geometry: "rect",
	connectable: true,
} as const satisfies ObjectFeatures;

const plainMapper = createFrameMapper(PLAIN_FEATURES as never);

const plainPlugin: CanvasPlugin = {
	id: "plain-plugin",
	objects: {
		plain: defineObject({
			features: PLAIN_FEATURES,
			validateDoc: () => [],
			factory: createFrameObjectFactory({
				type: "plain",
				x: 0,
				y: 0,
				width: 100,
				height: 60,
			}),
			mapper: plainMapper as never,
			stateValidator: createFrameStateValidator(PLAIN_FEATURES),
			component: () => null,
			behavior: createFrameBehavior() as never,
			menu: [],
		}),
		fixed: defineObject({
			features: FIXED_FEATURES,
			validateDoc: () => [],
			mapper: createFrameMapper(FIXED_FEATURES as never) as never,
			stateValidator: createFrameStateValidator(FIXED_FEATURES),
			component: () => null,
			behavior: createFrameBehavior() as never,
			menu: [],
		}),
	},
};

const registries = createCanvasRegistries({ plugins: [plainPlugin] });
const canvasReducer = createCanvasReducer(registries);

/** A `plain` and a `rect` on the same box, x 0..100, y 0..60, each alone on its own canvas. */
const stateOf = (type: "plain" | "fixed" | "rect"): CanvasControllerState =>
	createInitialControllerState(
		{
			version: 1,
			root: [{ id: "shape", type, x: 0, y: 0, width: 100, height: 60 }],
		} as unknown as CanvasDoc,
		registries,
	);

const selected = (state: CanvasControllerState): CanvasControllerState => ({
	...state,
	selection: selectionOf(["shape"]),
});

/** The frame fields alone, which is what the two types are compared on. */
const frameOf = (object: ObjectState | undefined) => {
	const { cx, cy, width, height } = object as unknown as Record<string, number>;
	return { cx, cy, width, height };
};

describe("a frame type declaring the object form of transform with no flag", () => {
	it("maps to a state carrying no turn fields", () => {
		const plain = stateOf("plain").objects.shape;

		expect(plain).toMatchObject({ cx: 50, cy: 30, width: 100, height: 60 });
		expect(plain).not.toHaveProperty("rotation");
		expect(plain).not.toHaveProperty("scaleX");
		expect(plain).not.toHaveProperty("scaleY");
		expect(plain).not.toHaveProperty("lockAspectRatio");
	});

	it("is resized through the reducer as an unturned rect is, writing no turn fields", () => {
		const resize = (state: CanvasControllerState) =>
			canvasReducer(selected(state), {
				type: "TRANSFORM_PROPERTY_UPDATE",
				property: "width",
				value: 40,
				commit: true,
			}).objects.shape;

		const plain = resize(stateOf("plain"));

		expect(frameOf(plain)).toEqual(frameOf(resize(stateOf("rect"))));
		expect(plain).not.toHaveProperty("rotation");
		expect(plain).not.toHaveProperty("scaleX");
	});

	it("offers the snap and hit-test points of an unturned rect", () => {
		const plain = stateOf("plain");
		const rect = stateOf("rect");

		expect(
			collectObjectPoints(plain.objects.shape, plain.objects, registries),
		).toEqual(
			collectObjectPoints(rect.objects.shape, rect.objects, registries),
		);
	});

	it("is bounded, and exported, as an unturned rect is", () => {
		const plain = stateOf("plain");
		const rect = stateOf("rect");

		expect(
			calcObjectBoundingBox(plain.objects.shape, plain.objects, registries),
		).toEqual(
			calcObjectBoundingBox(rect.objects.shape, rect.objects, registries),
		);
		expect(calcContentBounds(plain.objects, registries)).toEqual(
			calcContentBounds(rect.objects, registries),
		);
	});
});

describe("a frame type declaring no transform", () => {
	it("is given every resize handle", () => {
		const fixed = stateOf("fixed").objects.shape;

		expect(
			resolveTransformHandles(registries.objectTransformHandles.resolve(fixed)),
		).toEqual({ resize: true });
	});

	it("takes a stated width through the reducer, recording it", () => {
		const state = selected(stateOf("fixed"));

		const next = canvasReducer(state, {
			type: "TRANSFORM_PROPERTY_UPDATE",
			property: "width",
			value: 40,
			commit: true,
		});

		// The left edge stays where it was, as the width handle on the right leaves it.
		expect(frameOf(next.objects.shape)).toEqual({
			cx: 20,
			cy: 30,
			width: 40,
			height: 60,
		});
		expect(next.history.past).toHaveLength(state.history.past.length + 1);
	});
});
