import type { Rect } from "@jiscribe/geometry";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type {
	ObjectPartKindDefinition,
	ObjectPartPlacement,
} from "../ObjectPartKindRegistry";
import {
	createObjectPartKindRegistry,
	IDENTITY_PART_PLACEMENT_TRANSFORM,
} from "../ObjectPartKindRegistry";

const partOf = (kind: string): ObjectPartKindDefinition => ({
	kind,
	has: () => true,
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ObjectPartKindRegistry", () => {
	it("hands back the definition registered for a type and kind", () => {
		const registry = createObjectPartKindRegistry();
		const vertex = partOf("vertex");

		registry.register("polyline", [vertex]);

		expect(registry.get("polyline", "vertex")).toBe(vertex);
	});

	it("answers undefined for a type or a kind nobody registered", () => {
		const registry = createObjectPartKindRegistry();
		registry.register("polyline", [partOf("vertex")]);

		expect(registry.get("polyline", "textSlot")).toBeUndefined();
		expect(registry.get("rect", "vertex")).toBeUndefined();
	});

	it("keeps every kind a type declares apart", () => {
		const registry = createObjectPartKindRegistry();
		const vertex = partOf("vertex");
		const slot = partOf("textSlot");

		registry.register("polyline", [vertex, slot]);

		expect(registry.get("polyline", "vertex")).toBe(vertex);
		expect(registry.get("polyline", "textSlot")).toBe(slot);
	});

	it("throws on a repeated kind rather than letting the second shadow the first", () => {
		const registry = createObjectPartKindRegistry();

		expect(() =>
			registry.register("polyline", [partOf("vertex"), partOf("vertex")]),
		).toThrow(/vertex/);
	});

	it("takes a kind spelled as an identifier", () => {
		const registry = createObjectPartKindRegistry();

		expect(() =>
			registry.register("table", [
				partOf("textSlot"),
				partOf("vertex"),
				partOf("cell_2"),
				partOf("table-cell"),
			]),
		).not.toThrow();
	});

	it("throws on a kind that is no identifier", () => {
		const registry = createObjectPartKindRegistry();

		// Holding the separator of a part address would make the split ambiguous.
		expect(() => registry.register("table", [partOf("cell:row")])).toThrow(
			/cell:row/,
		);
		expect(() => registry.register("table", [partOf("")])).toThrow(
			/identifier/,
		);
		expect(() => registry.register("table", [partOf("2cells")])).toThrow(
			/2cells/,
		);
		expect(() => registry.register("table", [partOf("cell row")])).toThrow(
			/cell row/,
		);
	});

	// Registration is per type rather than additive, the way a definition is
	// applied whole (applyObjectDefinition).
	it("replaces everything a type had registered before", () => {
		const registry = createObjectPartKindRegistry();
		registry.register("polyline", [partOf("vertex")]);

		registry.register("polyline", [partOf("textSlot")]);

		expect(registry.get("polyline", "vertex")).toBeUndefined();
		expect(registry.get("polyline", "textSlot")).toBeDefined();
	});

	it("forgets every type on clear", () => {
		const registry = createObjectPartKindRegistry();
		registry.register("polyline", [partOf("vertex")]);

		registry.clear();

		expect(registry.get("polyline", "vertex")).toBeUndefined();
	});

	it("takes a definition narrowed to the type's own state", () => {
		type PointyState = ObjectState & { points: { x: number; y: number }[] };
		const registry = createObjectPartKindRegistry();
		const pointy: ObjectPartKindDefinition<PointyState> = {
			kind: "vertex",
			has: (object, partId) => Number(partId) < object.points.length,
		};

		registry.register<PointyState>("polyline", [pointy]);

		expect(registry.get("polyline", "vertex")).toBe(pointy);
	});
});

describe("ObjectPartKindRegistry.resolvePlacement", () => {
	const rect = {
		id: "r1",
		type: "rect",
		cx: 40,
		cy: 30,
		width: 80,
		height: 60,
		scaleX: -1,
		scaleY: 1,
		rotation: 30,
	} as unknown as ObjectState;
	const line = { id: "l1", type: "line", points: [] } as unknown as ObjectState;
	const objects = { r1: rect, l1: line };
	const CELL_REGION: Rect = { x: -40, y: -30, width: 40, height: 30 };
	const regionKind: ObjectPartKindDefinition = {
		kind: "cell",
		has: () => true,
		region: (_object, partId) => (partId === "gone" ? null : CELL_REGION),
	};
	const pointKind: ObjectPartKindDefinition = { kind: "tail", has: () => true };

	/** A registry holding `kinds` under both the rect and the line type. */
	const registryOf = (...kinds: ObjectPartKindDefinition[]) => {
		const registry = createObjectPartKindRegistry();
		registry.register("rect", kinds);
		registry.register("line", kinds);
		return registry;
	};

	it("carries a kind's region by the owner itself, for an owner with a transformed box", () => {
		const placement = registryOf(regionKind).resolvePlacement(
			rect,
			"cell",
			"a",
			objects,
		);

		expect(placement?.region).toEqual(CELL_REGION);
		expect(placement?.transform).toBe(rect);
	});

	it("carries a kind's region by the transform handed in, read once by the caller", () => {
		const ownerTransform = {
			cx: 40,
			cy: 30,
			scaleX: -1,
			scaleY: 1,
			rotation: 30,
		} as const;
		const placement = registryOf(regionKind).resolvePlacement(
			rect,
			"cell",
			"a",
			objects,
			ownerTransform,
		);

		expect(placement?.region).toEqual(CELL_REGION);
		expect(placement?.transform).toBe(ownerTransform);
	});

	it("places nowhere a part whose region answers null", () => {
		expect(
			registryOf(regionKind).resolvePlacement(rect, "cell", "gone", objects),
		).toBeNull();
	});

	it("places nowhere a part whose place or region throws, warning once per state", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const failing = () => {
			throw new Error("no layout");
		};
		const registry = registryOf(
			{ ...partOf("cell"), region: failing },
			{ ...partOf("tip"), place: failing },
		);

		expect(registry.resolvePlacement(rect, "cell", "a", objects)).toBeNull();
		expect(registry.resolvePlacement(rect, "cell", "b", objects)).toBeNull();
		expect(registry.resolvePlacement(rect, "tip", "a", objects)).toBeNull();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith(
			`[Canvas] the "cell" part "a" of rect ${rect.id} could not be placed: no layout`,
		);

		registry.resolvePlacement({ ...rect }, "cell", "a", objects);
		expect(warn).toHaveBeenCalledTimes(2);
	});

	it("throws for a region-only kind on an owner with no transformed box, naming the kind and the type", () => {
		expect(() =>
			registryOf(regionKind).resolvePlacement(line, "cell", "a", objects),
		).toThrow(/"cell" part kind of type "line".*declare place/);
	});

	it("places nowhere a kind declaring neither place nor region, whatever the owner", () => {
		const registry = registryOf(pointKind);

		expect(registry.resolvePlacement(line, "tail", "tip", objects)).toBeNull();
		expect(registry.resolvePlacement(rect, "tail", "tip", objects)).toBeNull();
	});

	it("places nowhere a part of a type, or of a kind, nobody registered", () => {
		const registry = createObjectPartKindRegistry();
		registry.register("rect", [regionKind]);

		expect(registry.resolvePlacement(line, "cell", "a", objects)).toBeNull();
		expect(registry.resolvePlacement(rect, "tail", "a", objects)).toBeNull();
	});

	it("answers a kind's own place as it stands, handed the objects, ahead of its region", () => {
		const placed: ObjectPartPlacement = {
			region: { x: 10, y: 20, width: 30, height: 40 },
			transform: IDENTITY_PART_PLACEMENT_TRANSFORM,
		};
		const seen: unknown[] = [];
		const registry = registryOf({
			...regionKind,
			place: (object, partId, context) => {
				seen.push([object, partId, context]);
				return partId === "gone" ? null : placed;
			},
		});

		expect(registry.resolvePlacement(rect, "cell", "a", objects)).toBe(placed);
		expect(registry.resolvePlacement(line, "cell", "gone", objects)).toBeNull();
		expect(seen).toEqual([
			[rect, "a", { objects }],
			[line, "gone", { objects }],
		]);
	});

	it("shares one frozen identity transform", () => {
		expect(IDENTITY_PART_PLACEMENT_TRANSFORM).toEqual({
			cx: 0,
			cy: 0,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		expect(Object.isFrozen(IDENTITY_PART_PLACEMENT_TRANSFORM)).toBe(true);
	});
});
