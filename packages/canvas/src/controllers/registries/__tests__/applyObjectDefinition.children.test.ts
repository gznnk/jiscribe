import { describe, expect, it } from "vitest";

import { defineObject } from "../../../plugin/ObjectTypeDefinition";
import type { ObjectTypeDefinition } from "../../../plugin/ObjectTypeDefinition";
import { applyObjectDefinition } from "../applyObjectDefinition";
import { createTestRegistries } from "../createCanvasRegistries";

/** A type declaring it holds objects the way `children` says. */
const buildHoldingDefinition = (
	type: string,
	children: "free" | "flow",
): ObjectTypeDefinition =>
	defineObject({
		features: { type, geometry: "rect", children },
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

describe("applyObjectDefinition: features.children", () => {
	it("refuses a type other than group holding objects freely", () => {
		expect(() =>
			applyObjectDefinition(
				createTestRegistries(),
				"frame",
				buildHoldingDefinition("frame", "free"),
			),
		).toThrow(
			'ObjectTypeDefinition "frame": features.children "free" is the "group" type\'s alone',
		);
	});

	it("refuses a type other than flow stacking objects", () => {
		expect(() =>
			applyObjectDefinition(
				createTestRegistries(),
				"column",
				buildHoldingDefinition("column", "flow"),
			),
		).toThrow(
			'ObjectTypeDefinition "column": features.children "flow" is the "flow" type\'s alone',
		);
	});

	it("registers the built-in group and flow, which own the two kinds", () => {
		const registries = createTestRegistries();

		expect(registries.objectMapper.getFeatures("group")?.children).toBe("free");
		expect(registries.objectMapper.getFeatures("flow")?.children).toBe("flow");
	});
});
