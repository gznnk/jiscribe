import type { ObjectFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { defineObject } from "../../../plugin/ObjectTypeDefinition";
import type { ObjectTypeDefinition } from "../../../plugin/ObjectTypeDefinition";
import { applyObjectDefinition } from "../applyObjectDefinition";
import { createTestRegistries } from "../createCanvasRegistries";

// Minimal stand-in for an object type, mirroring buildFakeDefinition in
// createCanvasRegistries.test.ts.
const buildFakeDefinition = (features: ObjectFeatures): ObjectTypeDefinition =>
	defineObject({
		features,
		validateDoc: () => [],
		mapper: {
			toDoc: (state) => ({ id: state.id, type: features.type }),
			toState: (doc) => ({ id: doc.id, type: features.type }),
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

describe("applyObjectDefinition: curve", () => {
	it("refuses features.curve on a type whose geometry is not poly", () => {
		expect(() =>
			applyObjectDefinition(
				createTestRegistries(),
				"blob",
				buildFakeDefinition({ type: "blob", geometry: "rect", curve: true }),
			),
		).toThrow(
			'ObjectDocDefinition "blob": features.curve needs geometry "poly", the handles bending the segments between vertices (declares "rect")',
		);
	});

	it("takes features.curve on a poly type", () => {
		expect(() =>
			applyObjectDefinition(
				createTestRegistries(),
				"blob",
				buildFakeDefinition({ type: "blob", geometry: "poly", curve: true }),
			),
		).not.toThrow();
	});
});
