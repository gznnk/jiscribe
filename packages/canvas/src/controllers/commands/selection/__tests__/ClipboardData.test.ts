import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import { isValidConnectorState } from "../../../../states/objects/connector/validateConnectorState";
import { isValidFigureState } from "../../../../states/objects/primitives/figure/validateFigureState";
import { isValidFlowState } from "../../../../states/objects/primitives/flow/validateFlowState";
import { isValidGroupState } from "../../../../states/objects/primitives/group/validateGroupState";
import { isValidRectState } from "../../../../states/objects/primitives/rect/validateRectState";
import type { ObjectMapperRegistry } from "../../../../states/registry/ObjectMapperRegistry";
import { createObjectStateValidatorRegistry } from "../../../../states/registry/ObjectStateValidatorRegistry";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { isClipboardData as isClipboardDataRaw } from "../ClipboardData";

// This suite drives the validator registry directly (clear/register per case,
// including the empty-registry case), so it owns a fresh local instance and binds
// it into the `isClipboardData` wrapper below. The declarations are the built-in ones.
const objectStateValidatorRegistry = createObjectStateValidatorRegistry();
const { objectMapper } = createTestRegistries();

const isClipboardData = (value: unknown): boolean =>
	isClipboardDataRaw(value, objectStateValidatorRegistry, objectMapper);

// The `body` slot is part of a rect's normal form — the mapper materializes it
// for every rect — so a copied one always carries it (issue #235).
const rect = (id: string) => ({
	id,
	type: "rect",
	cx: 0,
	cy: 0,
	width: 10,
	height: 10,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
	text: { body: { text: "" } },
});

const group = (id: string, childIds: string[]) => ({
	id,
	type: "group",
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
	childIds,
});

/**
 * A connector with source as owner (owned endpoint) and target as free.
 * A connector requires at least one endpoint to be owned, so this is the minimal test form.
 */
const connector = (id: string, sourceOwnerId: string) => ({
	id,
	type: "connector",
	...connectorLabelToState(undefined),
	points: [],
	source: {
		owner: { id: sourceOwnerId },
		anchor: { kind: "center" },
	},
	target: { anchor: { kind: "free", point: { x: 1, y: 1 } } },
});

const baseClipboard = (
	objects: Record<string, unknown>,
	rootIds: string[],
) => ({
	__type: "jiscribe-canvas-clipboard",
	version: 1,
	center: { x: 0, y: 0 },
	rootIds,
	objects,
});

describe("isClipboardData", () => {
	beforeEach(() => {
		objectStateValidatorRegistry.clear();
		objectStateValidatorRegistry.register("rect", isValidRectState);
		objectStateValidatorRegistry.register("group", isValidGroupState);
		objectStateValidatorRegistry.register("connector", isValidConnectorState);
	});
	afterEach(() => {
		objectStateValidatorRegistry.clear();
	});

	describe("basic structure", () => {
		it("valid clipboard data is true", () => {
			const data = baseClipboard({ r1: rect("r1") }, ["r1"]);
			expect(isClipboardData(data)).toBe(true);
		});

		it("is false when __type / version / center / rootIds are invalid", () => {
			const ok = baseClipboard({ r1: rect("r1") }, ["r1"]);
			expect(isClipboardData({ ...ok, __type: "other" })).toBe(false);
			expect(isClipboardData({ ...ok, version: 2 })).toBe(false);
			expect(isClipboardData({ ...ok, center: { x: 0 } })).toBe(false);
			expect(isClipboardData({ ...ok, rootIds: [1] })).toBe(false);
			expect(isClipboardData(null)).toBe(false);
		});

		it("is false when rootIds contains an id not present in objects", () => {
			const data = baseClipboard({ r1: rect("r1") }, ["r1", "missing"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when the map key and the object id do not match", () => {
			// key "kX" but id "r1". Since references resolve by id, self-containment breaks.
			const data = baseClipboard({ kX: rect("r1") }, ["r1"]);
			expect(isClipboardData(data)).toBe(false);
		});
	});

	describe("delegation of per-type validation", () => {
		it("structurally invalid (missing width) is false", () => {
			const broken = { ...rect("r1"), width: undefined };
			expect(isClipboardData(baseClipboard({ r1: broken }, ["r1"]))).toBe(
				false,
			);
		});

		it("a stroke containing a CSS injection is false", () => {
			const malicious = {
				...rect("r1"),
				stroke: "red; } body { background: url(x)",
			};
			expect(isClipboardData(baseClipboard({ r1: malicious }, ["r1"]))).toBe(
				false,
			);
		});

		it("an unregistered type is false", () => {
			const unknown = { id: "x1", type: "evil", cx: 0, cy: 0 };
			expect(isClipboardData(baseClipboard({ x1: unknown }, ["x1"]))).toBe(
				false,
			);
		});

		it("is false even for a known type when the registry is uninitialized (empty)", () => {
			objectStateValidatorRegistry.clear();
			const data = baseClipboard({ r1: rect("r1") }, ["r1"]);
			expect(isClipboardData(data)).toBe(false);
		});
	});

	describe("referential integrity (self-containment / #40)", () => {
		it("groups/connectors whose childIds / endpoints are self-contained are true", () => {
			const objects = {
				r1: { ...rect("r1"), parentId: "g1" },
				g1: group("g1", ["r1"]),
				c1: connector("c1", "r1"),
			};
			const data = baseClipboard(objects, ["g1", "c1"]);
			expect(isClipboardData(data)).toBe(true);
		});

		it("is false when a group's childIds point to an id not in objects (reference hijacking)", () => {
			// "ghost" is not in objects. It could hijack an existing id on the paste-target canvas.
			const objects = { r1: rect("r1"), g1: group("g1", ["r1", "ghost"]) };
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when a connector's endpoint owner points to an id not in objects", () => {
			// owner "ghost" is not in objects. It could bind arbitrarily to an existing object.
			const objects = { c1: connector("c1", "ghost") };
			const data = baseClipboard(objects, ["c1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("a connector with both ends free is false (at least one must be owned)", () => {
			const floating = {
				id: "c1",
				type: "connector",
				...connectorLabelToState(undefined),
				points: [],
				source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
				target: { anchor: { kind: "free", point: { x: 1, y: 1 } } },
			};
			const data = baseClipboard({ c1: floating }, ["c1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("a group with empty childIds is false", () => {
			const data = baseClipboard({ g1: group("g1", []) }, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});
	});

	describe("childIds only on a type declaring children", () => {
		it("is false for a rect carrying childIds, whose type declares none", () => {
			// The rect validator lets the extra key through; downstream code would
			// take the rect for a parent and walk into r2.
			const objects = {
				r1: { ...rect("r1"), childIds: ["r2"] },
				r2: rect("r2"),
			};
			const data = baseClipboard(objects, ["r1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false for a rect carrying childIds and features claiming children", () => {
			// The declaration is read from the canvas's registry, not from the data.
			const objects = {
				r1: {
					...rect("r1"),
					features: { type: "rect", geometry: "rect", children: true },
					childIds: ["r2"],
				},
				r2: rect("r2"),
			};
			const data = baseClipboard(objects, ["r1"]);
			expect(isClipboardData(data)).toBe(false);
		});
	});

	describe("acyclicity (#46)", () => {
		it("a group with self-referencing childIds is false", () => {
			// childIds:["g1"] is self-contained (g1 is in objects) but cyclic.
			// An unguarded recursive consumer would infinitely recurse → stack overflow (DoS).
			const data = baseClipboard({ g1: group("g1", ["g1"]) }, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("groups with mutually referencing childIds are false", () => {
			const objects = {
				g1: group("g1", ["g2"]),
				g2: group("g2", ["g1"]),
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when there is a cycle even in deep nesting", () => {
			const objects = {
				g1: group("g1", ["g2"]),
				g2: group("g2", ["g3"]),
				g3: group("g3", ["g1"]),
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("non-cyclic nested groups are true", () => {
			const objects = {
				r1: { ...rect("r1"), parentId: "g2" },
				r2: { ...rect("r2"), parentId: "g2" },
				g2: { ...group("g2", ["r1", "r2"]), parentId: "g1" },
				r3: { ...rect("r3"), parentId: "g1" },
				g1: group("g1", ["g2", "r3"]),
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(true);
		});
	});

	describe("one parent per child", () => {
		it("is false when one group lists the same child twice", () => {
			const objects = { r1: rect("r1"), g1: group("g1", ["r1", "r1"]) };
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when two groups share a child, though nothing is cyclic", () => {
			const objects = {
				r1: rect("r1"),
				r2: rect("r2"),
				g2: group("g2", ["r1", "r2"]),
				g1: group("g1", ["g2", "r1"]),
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when a listed child's parentId names another object", () => {
			const objects = {
				r1: { ...rect("r1"), parentId: "g2" },
				r2: rect("r2"),
				g1: group("g1", ["r1", "r2"]),
				g2: group("g2", ["g1", "r3"]),
				r3: rect("r3"),
			};
			const data = baseClipboard(objects, ["g2"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when a listed child carries no parentId", () => {
			// Pasted, the clone would stay listed by its parent while naming none, so
			// dissolving a group around it would rewrite the root list instead of the
			// parent's, leaving the parent a dangling id.
			const objects = {
				r1: rect("r1"),
				r2: { ...rect("r2"), parentId: "g1" },
				g1: group("g1", ["r1", "r2"]),
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is true when each listed child's parentId names the group listing it", () => {
			const objects = {
				r1: { ...rect("r1"), parentId: "g1" },
				r2: { ...rect("r2"), parentId: "g1" },
				g1: group("g1", ["r1", "r2"]),
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(true);
		});

		it("is false for a group whose parentId names itself", () => {
			// Pasted, the clone's parentId would be its own id, and every walk up
			// parentId (countGroupDepth in the settling) would never end.
			const objects = {
				r1: rect("r1"),
				r2: rect("r2"),
				g1: { ...group("g1", ["r1", "r2"]), parentId: "g1" },
			};
			const data = baseClipboard(objects, ["g1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false for two objects whose parentIds name each other, listed by nobody", () => {
			const objects = {
				r1: { ...rect("r1"), parentId: "r2" },
				r2: { ...rect("r2"), parentId: "r1" },
			};
			const data = baseClipboard(objects, ["r1", "r2"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when an object's parentId names a payload group that does not list it", () => {
			const objects = {
				r1: rect("r1"),
				r2: rect("r2"),
				g1: group("g1", ["r1", "r2"]),
				r3: { ...rect("r3"), parentId: "g1" },
			};
			const data = baseClipboard(objects, ["g1", "r3"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is true for a root whose parentId names nothing in the payload", () => {
			// A copied group member: cloneObjects drops the parentId on paste.
			const objects = { r1: { ...rect("r1"), parentId: "outside" } };
			const data = baseClipboard(objects, ["r1"]);
			expect(isClipboardData(data)).toBe(true);
		});

		it("refuses 30 nested groups each listing the next twice, without walking 2^30 paths", () => {
			const objects: Record<string, unknown> = { r1: rect("r1") };
			const depth = 30;
			for (let level = 0; level < depth; level++) {
				const nextId = level === depth - 1 ? "r1" : `g${level + 1}`;
				objects[`g${level}`] = group(`g${level}`, [nextId, nextId]);
			}
			const data = baseClipboard(objects, ["g0"]);

			const startedAt = performance.now();
			expect(isClipboardData(data)).toBe(false);
			expect(performance.now() - startedAt).toBeLessThan(1000);
		});
	});

	describe("roots", () => {
		it("is false when rootIds names one object twice", () => {
			const data = baseClipboard({ r1: rect("r1") }, ["r1", "r1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when a root is also listed by a group", () => {
			const objects = {
				r1: rect("r1"),
				r2: rect("r2"),
				g1: group("g1", ["r1", "r2"]),
			};
			const data = baseClipboard(objects, ["g1", "r1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when a root is also listed by a group, though the objects add up", () => {
			// r3 is neither a root nor listed, so the count of roots and listed
			// objects alone would match the payload's size.
			const objects = {
				r1: rect("r1"),
				r2: rect("r2"),
				g1: group("g1", ["r1", "r2"]),
				r3: rect("r3"),
			};
			const data = baseClipboard(objects, ["g1", "r1"]);
			expect(isClipboardData(data)).toBe(false);
		});

		it("is false when an object is neither a root nor listed by a group", () => {
			const data = baseClipboard({ r1: rect("r1"), r2: rect("r2") }, ["r1"]);
			expect(isClipboardData(data)).toBe(false);
		});
	});

	describe("where a flow and what it holds may sit", () => {
		const flow = (id: string, childIds: string[]) => ({
			id,
			type: "flow",
			cx: 100,
			cy: 50,
			width: 200,
			height: 100,
			minWidth: 88,
			childIds,
		});
		/** A type whose body is source the shape draws (`features.text: "source"`), as markdown. */
		const sourceShape = (id: string) => ({ ...rect(id), type: "source-shape" });
		const mapperWithSourceShape: ObjectMapperRegistry = Object.assign(
			Object.create(objectMapper) as ObjectMapperRegistry,
			{
				getFeatures: (type: string) =>
					type === "source-shape"
						? { ...objectMapper.getFeatures("rect"), text: "source" }
						: objectMapper.getFeatures(type),
			},
		);
		const isClipboardDataWithSourceShape = (value: unknown): boolean =>
			isClipboardDataRaw(
				value,
				objectStateValidatorRegistry,
				mapperWithSourceShape,
			);

		beforeEach(() => {
			objectStateValidatorRegistry.register("flow", isValidFlowState);
			objectStateValidatorRegistry.register("source-shape", () => true);
			objectStateValidatorRegistry.register("figure", isValidFigureState);
		});

		it("is true for a flow at a root, holding a group", () => {
			const objects = {
				f1: flow("f1", ["g1"]),
				g1: { ...group("g1", ["r1", "r2"]), parentId: "f1" },
				r1: { ...rect("r1"), parentId: "g1" },
				r2: { ...rect("r2"), parentId: "g1" },
			};
			expect(isClipboardData(baseClipboard(objects, ["f1"]))).toBe(true);
		});

		it.each([
			["narrower than the narrowest a flow may be", { width: 70 }],
			[
				"whose padding leaves too little room between its sides",
				{ padding: 30, width: 90, minWidth: 100 },
			],
			["whose minWidth is not the one its padding gives", { minWidth: 40 }],
		])("is false for a flow %s", (_label, override) => {
			const objects = { f1: { ...flow("f1", []), ...override } };
			expect(isClipboardData(baseClipboard(objects, ["f1"]))).toBe(false);
		});

		it("is false for a flow inside a group", () => {
			const objects = {
				g1: group("g1", ["f1", "r1"]),
				f1: { ...flow("f1", []), parentId: "g1" },
				r1: { ...rect("r1"), parentId: "g1" },
			};
			expect(isClipboardData(baseClipboard(objects, ["g1"]))).toBe(false);
		});

		it("is false for a flow inside a flow", () => {
			const objects = {
				f1: flow("f1", ["f2"]),
				f2: { ...flow("f2", []), parentId: "f1" },
			};
			expect(isClipboardData(baseClipboard(objects, ["f1"]))).toBe(false);
		});

		it("is false for a source-drawn type anywhere in a flow outside a figure, and true outside one", () => {
			const inFigure = {
				f1: flow("f1", ["g1"]),
				g1: { ...group("g1", ["s1", "r1"]), parentId: "f1" },
				s1: { ...sourceShape("s1"), parentId: "g1" },
				r1: { ...rect("r1"), parentId: "g1" },
			};
			expect(
				isClipboardDataWithSourceShape(baseClipboard(inFigure, ["f1"])),
			).toBe(false);
			expect(
				isClipboardDataWithSourceShape(
					baseClipboard({ s1: sourceShape("s1") }, ["s1"]),
				),
			).toBe(true);
		});

		it("is true for a source-drawn type in a figure, a group in it among them", () => {
			const figure = (id: string, childIds: string[]) => ({
				id,
				type: "figure",
				parentId: "f1",
				cx: 100,
				cy: 50,
				width: 152,
				height: 60,
				minHeight: 40,
				childIds,
			});
			const objects = {
				f1: flow("f1", ["fig"]),
				fig: figure("fig", ["s1", "g1"]),
				s1: { ...sourceShape("s1"), parentId: "fig" },
				g1: { ...group("g1", ["s2", "r1"]), parentId: "fig" },
				s2: { ...sourceShape("s2"), parentId: "g1" },
				r1: { ...rect("r1"), parentId: "g1" },
			};
			expect(
				isClipboardDataWithSourceShape(baseClipboard(objects, ["f1"])),
			).toBe(true);
		});

		it("is false for a source-drawn type in a figure a group in a flow holds, which pasting dissolves", () => {
			const objects = {
				f1: flow("f1", ["g1"]),
				g1: { ...group("g1", ["fig", "r1"]), parentId: "f1" },
				fig: {
					id: "fig",
					type: "figure",
					parentId: "g1",
					cx: 100,
					cy: 50,
					width: 152,
					height: 60,
					minHeight: 40,
					childIds: ["s1"],
				},
				s1: { ...sourceShape("s1"), parentId: "fig" },
				r1: { ...rect("r1"), parentId: "g1" },
			};
			expect(
				isClipboardDataWithSourceShape(baseClipboard(objects, ["f1"])),
			).toBe(false);
		});
	});
});
