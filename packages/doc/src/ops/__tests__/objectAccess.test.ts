import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "./support/overArgumentLimit";
import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { presetDefinitionsWithColumn } from "../../rules/tree/__tests__/support/columnDefinition";
import { DocOperationError } from "../errors";
import {
	collectObjectIds,
	locateObjects,
	replaceSiblingRange,
	requireObjects,
} from "../utils/objectAccess";

/** A bare object; these helpers read nothing but `id`, `type` and a group's `children`. */
const leaf = (id: string, marker?: string): ObjectDoc =>
	({
		id,
		type: "rect",
		...(marker !== undefined ? { marker } : {}),
	}) as ObjectDoc;

const definitions = resolveDocDefinitions(undefined);

const group = (id: string, children: ObjectDoc[]): ObjectDoc =>
	({ id, type: "group", children }) as ObjectDoc;

/** `a`, then group `g` holding `b` and group `h` holding `c`, then `d`. */
const nestedDoc = (): CanvasDoc => ({
	version: 1,
	root: [
		leaf("a"),
		group("g", [leaf("b"), group("h", [leaf("c")])]),
		leaf("d"),
	],
});

describe("requireObjects", () => {
	it("returns the locations in the order the ids were given, group children included", () => {
		const doc = nestedDoc();

		const locations = requireObjects(doc, ["d", "c", "a", "b"], definitions);

		expect(locations.map(({ object }) => object.id)).toEqual([
			"d",
			"c",
			"a",
			"b",
		]);
		const [, nested] = locations;
		expect(nested.siblings[nested.index]).toBe(nested.object);
		expect(nested.siblings).toBe(
			(
				(doc.root[1] as unknown as { children: ObjectDoc[] })
					.children[1] as unknown as { children: ObjectDoc[] }
			).children,
		);
	});

	it("yields a repeated id once per time it was given", () => {
		const locations = requireObjects(nestedDoc(), ["b", "a", "b"], definitions);

		expect(locations.map(({ object }) => object.id)).toEqual(["b", "a", "b"]);
	});

	it("names every missing id in one error, in the order given", () => {
		expect(() =>
			requireObjects(nestedDoc(), ["x", "a", "y", "x"], definitions),
		).toThrow(new DocOperationError("object not found: x, y, x"));
	});

	it("takes the first in pre-order when the doc carries an id twice", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				group("g", [leaf("dup", "inside the group")]),
				leaf("dup", "at the root"),
			],
		};

		const [location] = requireObjects(doc, ["dup"], definitions);

		expect(location.object.marker).toBe("inside the group");
	});

	it("is empty for no ids", () => {
		expect(requireObjects(nestedDoc(), [], definitions)).toEqual([]);
	});
});

describe("locateObjects", () => {
	it("locates every object, groups and their children, when no ids are named", () => {
		expect([
			...locateObjects(nestedDoc(), undefined, definitions).keys(),
		]).toEqual(["a", "g", "b", "h", "c", "d"]);
	});

	it("leaves out the ids it was not asked for and the ones no object carries", () => {
		const located = locateObjects(
			nestedDoc(),
			new Set(["c", "missing"]),
			definitions,
		);

		expect([...located.keys()]).toEqual(["c"]);
	});

	it("keeps a group's own id ahead of a child carrying it too", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [group("dup", [leaf("dup")])],
		};

		expect(
			locateObjects(doc, undefined, definitions).get("dup")?.object.type,
		).toBe("group");
	});

	it("descends into a type other than the group by its declaration alone", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [{ id: "col", type: "column", children: [leaf("c")] } as ObjectDoc],
		};
		const locateWith = (declared: boolean) =>
			locateObjects(
				doc,
				undefined,
				resolveDocDefinitions({
					presetDefinitions: presetDefinitionsWithColumn(declared),
				}),
			);

		expect([...locateWith(true).keys()]).toEqual(["col", "c"]);
		expect([...locateWith(false).keys()]).toEqual(["col"]);
	});
});

/** `count` leaves, `n0` to `n<count - 1>`. */
const leaves = (count: number): ObjectDoc[] => {
	const objects: ObjectDoc[] = [];
	for (let index = 0; index < count; index += 1) {
		objects.push(leaf(`n${index}`));
	}
	return objects;
};

describe("collectObjectIds", () => {
	it("lists the object and everything below it, each parent before its children", () => {
		expect(collectObjectIds(nestedDoc().root[1])).toEqual(["g", "b", "h", "c"]);
	});

	it("lists a nested group holding more objects than a call can take as arguments", () => {
		const ids = collectObjectIds(
			group("outer", [group("inner", leaves(OVER_ARGUMENT_LIMIT))]),
		);

		expect(ids).toHaveLength(OVER_ARGUMENT_LIMIT + 2);
		expect(ids.slice(0, 3)).toEqual(["outer", "inner", "n0"]);
		expect(ids[ids.length - 1]).toBe(`n${OVER_ARGUMENT_LIMIT - 1}`);
	});
});

describe("replaceSiblingRange", () => {
	const idsOf = (siblings: readonly ObjectDoc[]): string[] =>
		siblings.map(({ id }) => id);

	it.each([
		["inserts at the start", 0, 0, ["x", "y", "n0", "n1", "n2"]],
		["inserts at the end", 3, 0, ["n0", "n1", "n2", "x", "y"]],
		["replaces one in the middle", 1, 1, ["n0", "x", "y", "n2"]],
		["replaces them all", 0, 3, ["x", "y"]],
	])("%s, in the array given", (_label, start, deleteCount, expected) => {
		const siblings = leaves(3);

		replaceSiblingRange(siblings, start, deleteCount, [leaf("x"), leaf("y")]);

		expect(idsOf(siblings)).toEqual(expected);
	});

	it("only removes when there is nothing to put in", () => {
		const siblings = leaves(3);

		replaceSiblingRange(siblings, 1, 1, []);

		expect(idsOf(siblings)).toEqual(["n0", "n2"]);
	});

	it.each([9_999, 10_000, 10_001, 20_000, 20_001])(
		"keeps the order of %i replacements, however many calls they go in by",
		(count) => {
			const siblings = leaves(3);
			const replacements: ObjectDoc[] = [];
			for (let index = 0; index < count; index += 1) {
				replacements.push(leaf(`x${index}`));
			}

			replaceSiblingRange(siblings, 1, 1, replacements);

			expect(idsOf(siblings)).toEqual(["n0", ...idsOf(replacements), "n2"]);
		},
	);
});
