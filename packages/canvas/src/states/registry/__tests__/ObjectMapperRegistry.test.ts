import type { RectDoc, ObjectType, GroupDoc } from "@jiscribe/doc";
import { GroupFeatures, RectFeatures } from "@jiscribe/doc";
import { describe, it, expect } from "vitest";

import {
	groupToDoc,
	groupToState,
} from "../../objects/primitives/group/GroupMapper";
import {
	rectToDoc,
	rectToState,
} from "../../objects/primitives/rect/RectMapper";
import { createObjectMapperRegistry } from "../ObjectMapperRegistry";

const rectDoc = {
	id: "rect-1",
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 60,
	rotation: 0,
	flipX: false,
	flipY: false,
} as unknown as RectDoc;

describe("ObjectMapperRegistry", () => {
	it("the features of a toState result are the same reference as the registered descriptor (not a copy)", () => {
		// if the reference were copied, memo's shallow compare would mismatch
		// every time and force a re-render of all objects, so reference identity
		// is an invariant.
		const registry = createObjectMapperRegistry();
		registry.register(
			"rect",
			{ toState: rectToState, toDoc: rectToDoc },
			RectFeatures,
		);

		const state = registry.toState(rectDoc);

		expect(state.features).toBe(RectFeatures);
		expect(state.features).toBe(registry.getFeatures("rect"));
	});

	it("hasType answers for a registered type and for one never registered", () => {
		const registry = createObjectMapperRegistry();
		registry.register(
			"rect",
			{ toState: rectToState, toDoc: rectToDoc },
			RectFeatures,
		);

		expect(registry.hasType("rect")).toBe(true);
		expect(registry.hasType("no-such-type" as ObjectType)).toBe(false);
	});

	it("copy knows the same types, and neither hears of a change to the other", () => {
		const registry = createObjectMapperRegistry();
		const rectMapper = { toState: rectToState, toDoc: rectToDoc };
		registry.register("rect", rectMapper, RectFeatures);

		const copiedRegistry = registry.copy();
		expect(copiedRegistry).not.toBe(registry);
		expect(copiedRegistry.toState(rectDoc).features).toBe(RectFeatures);

		const laterType = "registered-later" as ObjectType;
		copiedRegistry.register(laterType, rectMapper, RectFeatures);
		expect(registry.hasType(laterType)).toBe(false);
		registry.clear();
		expect(copiedRegistry.hasType("rect")).toBe(true);
	});

	it("hasType goes back to false after clear", () => {
		const registry = createObjectMapperRegistry();
		registry.register(
			"rect",
			{ toState: rectToState, toDoc: rectToDoc },
			RectFeatures,
		);
		registry.clear();

		expect(registry.hasType("rect")).toBe(false);
	});

	it("features do not leak into toDoc (allow-list pick)", () => {
		const registry = createObjectMapperRegistry();
		registry.register(
			"rect",
			{ toState: rectToState, toDoc: rectToDoc },
			RectFeatures,
		);

		const doc = registry.toDoc(registry.toState(rectDoc));

		expect("features" in doc).toBe(false);
	});

	it("throws when a type not declaring children maps to a state carrying childIds", () => {
		const registry = createObjectMapperRegistry();
		registry.register(
			"rect",
			{
				toState: (doc: RectDoc) => ({ ...rectToState(doc), childIds: [] }),
				toDoc: rectToDoc,
			},
			RectFeatures,
		);

		expect(() => registry.toState(rectDoc)).toThrow(
			`Mapper for object type 'rect' returned a state with "childIds", which only a type declaring features.children may hold`,
		);
	});

	it("maps a group, which declares children, to a state carrying childIds", () => {
		const registry = createObjectMapperRegistry();
		registry.register(
			"group",
			{ toState: groupToState, toDoc: groupToDoc },
			GroupFeatures,
		);
		const groupDoc = {
			id: "g1",
			type: "group",
			children: [],
		} as unknown as GroupDoc;

		expect(registry.toState(groupDoc)).toMatchObject({ childIds: [] });
	});
});
