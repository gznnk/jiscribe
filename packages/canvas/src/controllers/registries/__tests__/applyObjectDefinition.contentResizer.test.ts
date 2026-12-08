import type { ObjectDocTextRegionCalculator } from "@jiscribe/doc/plugin/ObjectDocTextRegion";
import { AUTO_HEIGHT_COMFORT_PADDING_EM } from "@jiscribe/doc/rules/text/block/autoHeightComfortPadding";
import { calcFullBoxTextRegion } from "@jiscribe/doc/rules/text/block/calcFullBoxTextRegion";
import { describe, expect, it } from "vitest";

import { defineObject } from "../../../plugin/ObjectTypeDefinition";
import type { ObjectTypeDefinition } from "../../../plugin/ObjectTypeDefinition";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type {
	ObjectContentResizeContext,
	ObjectContentResizer,
} from "../../../states/registry/ObjectContentResizerRegistry";
import {
	applyObjectDefinition,
	BUILTIN_OBJECT_DEFINITIONS,
} from "../applyObjectDefinition";
import { createTestRegistries } from "../createCanvasRegistries";

// Minimal stand-in for an object type, mirroring buildFakeDefinition in
// createCanvasRegistries.test.ts.
const buildFakeDefinition = (type: string): ObjectTypeDefinition =>
	defineObject({
		features: { type, geometry: "rect" },
		validateDoc: () => [],
		mapper: {
			toDoc: (state) => ({ id: state.id, type }),
			toState: (doc) => ({ id: doc.id, type }),
		},
		stateValidator: () => true,
		component: () => null,
		behavior: {
			moveByDelta: (state) => state,
			transformByGroup: (state) => state,
			rotateByGroup: (state) => state,
		},
		menu: [],
	});

describe("applyObjectDefinition: contentResizer", () => {
	it("registers the declaration for the type declaring it", () => {
		const registries = createTestRegistries();
		const contentResizer: ObjectContentResizer = (state) => state;
		applyObjectDefinition(
			registries,
			"measured",
			defineObject({
				...buildFakeDefinition("measured"),
				contentResizer,
			}),
		);

		expect(registries.objectContentResizer.get("measured")).toBe(
			contentResizer,
		);
	});

	it("hands the resizer of a type declaring text defaults those defaults on its context", () => {
		const registries = createTestRegistries();
		let seen: ObjectContentResizeContext | undefined;
		applyObjectDefinition(
			registries,
			"measured",
			defineObject({
				...buildFakeDefinition("measured"),
				features: { type: "measured", geometry: "rect", text: "body" },
				textRegion: calcFullBoxTextRegion,
				defaults: {
					type: "measured",
					x: 0,
					y: 0,
					textAlign: "left",
				} as ObjectTypeDefinition["defaults"],
				contentResizer: (state, context) => {
					seen = context;
					return state;
				},
			}),
		);

		registries.objectContentResizer.get("measured")?.(
			{ id: "m1", type: "measured" } as ObjectState,
			{},
		);

		expect(seen).toEqual({ textStyleDefaults: { textAlign: "left" } });
	});

	it("derives the height of an auto-height type with the room it declares", () => {
		// The object arrives at height 0, the mapper's fresh seed.
		const resizeWith = (
			autoHeightPaddingEm: number | undefined,
			textRegion?: ObjectDocTextRegionCalculator,
		): number => {
			const registries = createTestRegistries();
			applyObjectDefinition(
				registries,
				"boxed",
				defineObject({
					...BUILTIN_OBJECT_DEFINITIONS.rect,
					features: {
						...BUILTIN_OBJECT_DEFINITIONS.rect.features,
						type: "boxed",
					},
					...(textRegion === undefined ? {} : { textRegion }),
					autoHeightPaddingEm,
				}),
			);
			const resized = registries.objectContentResizer.get("boxed")?.(
				{
					id: "b1",
					type: "boxed",
					cx: 100,
					cy: 0,
					width: 200,
					height: 0,
					rotation: 0,
					scaleX: 1,
					scaleY: 1,
					autoHeight: true,
					text: { body: { text: "one line", fontSize: 16 } },
				} as unknown as ObjectState,
				{},
			);
			return (resized as unknown as { height: number }).height;
		};

		// 16px body × (2em − the 0.75em default) above and below.
		expect(resizeWith(2) - resizeWith(undefined)).toBe(
			16 * (2 - AUTO_HEIGHT_COMFORT_PADDING_EM) * 2,
		);
		// A region too thin for any text gives the fresh seed its one-line box,
		// which carries the declared room as well.
		const thinBand: ObjectDocTextRegionCalculator = ({ width }) => ({
			x: -width / 2,
			y: 0,
			width,
			height: 1,
		});
		expect(resizeWith(2, thinBand) - resizeWith(undefined, thinBand)).toBe(
			16 * (2 - AUTO_HEIGHT_COMFORT_PADDING_EM) * 2,
		);
	});

	it("leaves types that declare nothing unregistered", () => {
		const registries = createTestRegistries();
		applyObjectDefinition(registries, "plain", buildFakeDefinition("plain"));

		expect(registries.objectContentResizer.get("plain")).toBeUndefined();
	});

	it("registers the two built-ins whose box can be derived: the one storing no size, and the one whose doc may leave its height out", () => {
		const registries = createTestRegistries();

		expect(registries.objectContentResizer.get("text")).toBeDefined();
		expect(registries.objectContentResizer.get("rect")).toBeDefined();
		for (const type of [
			"ellipse",
			"group",
			"polygon",
			"polyline",
			"connector",
			"svg",
			"image",
		]) {
			expect(registries.objectContentResizer.get(type)).toBeUndefined();
		}
	});

	it("leaves the derivation inert for an object of an auto-height type that states its height", () => {
		const registries = createTestRegistries();
		const stated = {
			id: "r1",
			type: "rect",
			cx: 50,
			cy: 50,
			width: 100,
			height: 40,
		} as unknown as ObjectState;

		expect(registries.objectContentResizer.get("rect")?.(stated, {})).toBe(
			stated,
		);
	});
});
