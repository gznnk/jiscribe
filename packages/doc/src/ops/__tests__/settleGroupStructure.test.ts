import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { presetDefinitionsWithColumn } from "../../rules/tree/__tests__/support/columnDefinition";
import { settleGroupStructure } from "../utils/settleGroupStructure";

const definitions = resolveDocDefinitions(undefined);

/** A bare object; the settling reads nothing but `id`, `type` and a group's `children`. */
const leaf = (id: string): ObjectDoc => ({ id, type: "rect" }) as ObjectDoc;

const group = (
	id: string,
	children: ObjectDoc[],
	fields: Record<string, unknown> = {},
): ObjectDoc => ({ id, type: "group", ...fields, children }) as ObjectDoc;

const docOf = (...root: ObjectDoc[]): CanvasDoc => ({ version: 1, root });

describe("settleGroupStructure", () => {
	it("removes a group holding nothing", () => {
		const doc = docOf(leaf("a"), group("g", []), leaf("b"));

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: ["g"],
			dissolvedGroupIds: [],
		});
		expect(doc.root).toEqual([leaf("a"), leaf("b")]);
	});

	it("puts a group's one member at the index the group held, the member as written", () => {
		const member = { id: "b", type: "rect", x: 10, rotation: 30 } as ObjectDoc;
		const doc = docOf(
			leaf("a"),
			group("g", [member], {
				meta: { name: "pair" },
				rotation: 45,
				flipX: true,
				lockAspectRatio: true,
			}),
			leaf("c"),
		);

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: [],
			dissolvedGroupIds: ["g"],
		});
		expect(doc.root).toEqual([
			leaf("a"),
			{ id: "b", type: "rect", x: 10, rotation: 30 },
			leaf("c"),
		]);
		expect(doc.root[1]).toBe(member);
	});

	it("settles a group's one member inside the group that holds it", () => {
		const doc = docOf(group("outer", [leaf("a"), group("g", [leaf("b")])]));

		settleGroupStructure(doc, definitions);

		expect(doc.root).toEqual([group("outer", [leaf("a"), leaf("b")])]);
	});

	it("drops a group emptied by dropping the one group it held, innermost first", () => {
		const doc = docOf(group("outer", [group("inner", [])]));

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: ["inner", "outer"],
			dissolvedGroupIds: [],
		});
		expect(doc.root).toEqual([]);
	});

	it("dissolves a group left with one member once the group inside it is dropped", () => {
		const doc = docOf(group("outer", [leaf("a"), group("inner", [])]));

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: ["inner"],
			dissolvedGroupIds: ["outer"],
		});
		expect(doc.root).toEqual([leaf("a")]);
	});

	it("keeps a group whose dissolved inner group still counts as one member", () => {
		const doc = docOf(group("outer", [leaf("a"), group("inner", [leaf("b")])]));

		expect(settleGroupStructure(doc, definitions).dissolvedGroupIds).toEqual([
			"inner",
		]);
		expect(doc.root).toEqual([group("outer", [leaf("a"), leaf("b")])]);
	});

	it("dissolves a chain three deep in one call, innermost first", () => {
		const doc = docOf(
			leaf("a"),
			group("top", [group("middle", [group("bottom", [leaf("b")])])]),
		);

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: [],
			dissolvedGroupIds: ["bottom", "middle", "top"],
		});
		expect(doc.root).toEqual([leaf("a"), leaf("b")]);
	});

	it("dissolves a rotated group without turning its member", () => {
		const doc = docOf(group("g", [leaf("a")], { rotation: 30 }));

		expect(settleGroupStructure(doc, definitions).dissolvedGroupIds).toEqual([
			"g",
		]);
		expect(doc.root).toEqual([leaf("a")]);
	});

	it("counts an object of a type the definitions do not know as a member", () => {
		const unknownMember = { id: "x", type: "hexagram", spikes: 6 } as ObjectDoc;
		const doc = docOf(group("g", [leaf("a"), unknownMember]));

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: [],
			dissolvedGroupIds: [],
		});
		expect(doc.root).toEqual([group("g", [leaf("a"), unknownMember])]);
	});

	it("does not look inside an object of an unknown type for groups", () => {
		const unknownHolder = {
			id: "x",
			type: "hexagram",
			children: [group("g", [])],
		} as ObjectDoc;
		const doc = docOf(leaf("a"), unknownHolder);

		expect(settleGroupStructure(doc, definitions).droppedGroupIds).toEqual([]);
		expect(doc.root[1]).toEqual({
			id: "x",
			type: "hexagram",
			children: [group("g", [])],
		});
	});

	it("leaves a doc that keeps the rule untouched, every array the same one", () => {
		const children = [leaf("b"), leaf("c")];
		const doc = docOf(leaf("a"), group("g", children));
		const root = doc.root;
		const before = structuredClone(doc);

		expect(settleGroupStructure(doc, definitions)).toEqual({
			droppedGroupIds: [],
			dissolvedGroupIds: [],
		});
		expect(doc.root).toBe(root);
		expect((doc.root[1] as unknown as { children: ObjectDoc[] }).children).toBe(
			children,
		);
		expect(doc).toEqual(before);
	});

	it("settles a group held by a type other than the group, the rule applying to the group alone", () => {
		const settleWith = (declared: boolean) => {
			const doc = docOf({
				id: "col",
				type: "column",
				children: [group("g", [leaf("a")])],
			} as ObjectDoc);
			const settled = settleGroupStructure(
				doc,
				resolveDocDefinitions({
					presetDefinitions: presetDefinitionsWithColumn(declared),
				}),
			);
			return { settled, root: doc.root };
		};

		expect(settleWith(true)).toEqual({
			settled: { droppedGroupIds: [], dissolvedGroupIds: ["g"] },
			root: [{ id: "col", type: "column", children: [leaf("a")] }],
		});
		expect(settleWith(false)).toEqual({
			settled: { droppedGroupIds: [], dissolvedGroupIds: [] },
			root: [
				{ id: "col", type: "column", children: [group("g", [leaf("a")])] },
			],
		});
	});
});
