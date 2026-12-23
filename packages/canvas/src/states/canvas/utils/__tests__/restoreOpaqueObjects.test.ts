import type { ObjectDoc, OpaqueObjectDoc, ObjectType } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "../../../../controllers/__tests__/support/overArgumentLimit";
import { rebrand } from "../../../objects/utils/rebrand";
import type {
	OpaqueObjectLoadedPlace,
	OpaqueObjectPlacement,
} from "../../OpaqueObjectPlacement";
import { restoreOpaqueObjects } from "../restoreOpaqueObjects";

const isParentType = (type: ObjectType): boolean => type === "group";

const rect = (id: string): ObjectDoc => ({ id, type: "rect" });
const group = (id: string, children: ObjectDoc[]): ObjectDoc =>
	({ id, type: "group", children }) as ObjectDoc;

/** An opaque object of a type nothing here understands. */
const opaque = (
	id: string,
	children: readonly unknown[] = [],
): OpaqueObjectDoc =>
	rebrand<OpaqueObjectDoc>({ id, type: "hexagram", children });
const opaqueConnector = (
	id: string,
	sourceId: string,
	targetId: string,
): OpaqueObjectDoc =>
	rebrand<OpaqueObjectDoc>({
		id,
		type: "connector",
		source: { owner: { id: sourceId }, anchor: { kind: "center" } },
		target: { owner: { id: targetId }, anchor: { kind: "center" } },
	});

/**
 * Where it sat in the root: `knownSiblingIds` in drawing order, and how many of
 * them came before it.
 */
const place = (
	knownSiblingIds: readonly string[],
	precedingSiblingCount: number,
): OpaqueObjectLoadedPlace => ({
	knownSiblingIds,
	precedingSiblingCount,
});

const placement = (
	doc: OpaqueObjectDoc,
	loadedPlace: OpaqueObjectLoadedPlace,
): OpaqueObjectPlacement => ({ doc, loadedPlace });

const idsOf = (children: readonly ObjectDoc[]): string[] =>
	children.map(({ id }) => id);

describe("restoreOpaqueObjects", () => {
	it("puts one back after the sibling it was drawn after", () => {
		const root = [rect("r1"), rect("r2")];

		restoreOpaqueObjects(
			root,
			[placement(opaque("h1"), place(["r1", "r2"], 1))],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r1", "h1", "r2"]);
	});

	it("falls back to the one before it when that sibling is gone", () => {
		const root = [rect("r1"), rect("r3")];

		restoreOpaqueObjects(
			root,
			[placement(opaque("h1"), place(["r1", "r2", "r3"], 2))],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r1", "h1", "r3"]);
	});

	it("goes to the front when none of the preceding siblings remain", () => {
		const root = [rect("r3")];

		restoreOpaqueObjects(
			root,
			[placement(opaque("h1"), place(["r1", "r2", "r3"], 2))],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["h1", "r3"]);
	});

	it("passes over a preceding sibling that has been grouped since", () => {
		const root = [rect("r0"), group("g1", [rect("r1"), rect("r2")])];

		restoreOpaqueObjects(
			root,
			[placement(opaque("h1"), place(["r0", "r1", "r2"], 2))],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r0", "h1", "g1"]);
	});

	it("keeps the document order of two objects going back to the same point", () => {
		const root = [rect("r1")];

		restoreOpaqueObjects(
			root,
			[
				placement(opaque("h1"), place(["r1"], 1)),
				placement(opaque("h2"), place(["r1"], 1)),
			],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r1", "h1", "h2"]);
	});

	it("drops an opaque connector whose end object is no longer in the tree", () => {
		const root = [rect("r1")];

		restoreOpaqueObjects(
			root,
			[placement(opaqueConnector("c1", "r1", "r2"), place(["r1"], 1))],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r1"]);
	});

	it("keeps an opaque connector whose ends are all still there", () => {
		const root = [rect("r1"), rect("r2")];

		restoreOpaqueObjects(
			root,
			[placement(opaqueConnector("c1", "r1", "r2"), place(["r1", "r2"], 2))],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r1", "r2", "c1"]);
	});

	it("counts an end inside another opaque object as still there", () => {
		const root = [rect("r1")];

		restoreOpaqueObjects(
			root,
			[
				placement(opaque("h1", [{ id: "h1-inner" }]), place(["r1"], 1)),
				placement(opaqueConnector("c1", "r1", "h1-inner"), place(["r1"], 1)),
			],
			isParentType,
		);

		expect(idsOf(root)).toEqual(["r1", "h1", "c1"]);
	});

	it("returns the root it was given, rewritten in place", () => {
		const root = [rect("r1")];

		expect(
			restoreOpaqueObjects(
				root,
				[placement(opaque("h1"), place(["r1"], 1))],
				isParentType,
			),
		).toBe(root);
	});
});

describe("restoreOpaqueObjects into a large root", () => {
	it("puts one back among more siblings than a call can take as arguments", () => {
		const root: ObjectDoc[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			root.push(rect(`r${index}`));
		}

		const restored = restoreOpaqueObjects(
			root,
			[placement(opaque("h1"), place(["r0"], 1))],
			isParentType,
		);

		expect(restored).toBe(root);
		expect(root).toHaveLength(OVER_ARGUMENT_LIMIT + 1);
		expect(idsOf(root.slice(0, 3))).toEqual(["r0", "h1", "r1"]);
		expect(root[OVER_ARGUMENT_LIMIT].id).toBe(`r${OVER_ARGUMENT_LIMIT - 1}`);
	});
});
