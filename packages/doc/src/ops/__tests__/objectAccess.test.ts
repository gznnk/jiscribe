import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { DocOperationError } from "../errors";
import { locateObjects, requireObjects } from "../utils/objectAccess";

const definitions = resolveDocDefinitions(undefined);

/** A bare object; these helpers read nothing but `id`, `type` and a group's `children`. */
const leaf = (id: string, marker?: string): ObjectDoc =>
	({
		id,
		type: "rect",
		...(marker !== undefined ? { marker } : {}),
	}) as ObjectDoc;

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

	it("walks into a flow, recording it as the parent of what it stacks", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "f",
					type: "flow",
					children: [leaf("p")],
				} as unknown as ObjectDoc,
			],
		};

		expect(
			locateObjects(doc, undefined, definitions).get("p")?.parent?.id,
		).toBe("f");
	});

	it("does not walk into a flow the definitions do not register", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "f",
					type: "flow",
					children: [leaf("p")],
				} as unknown as ObjectDoc,
			],
		};
		const withoutFlow = resolveDocDefinitions({
			presetDefinitions: Object.fromEntries(
				[...definitions].filter(([type]) => type !== "flow"),
			),
		});

		expect([...locateObjects(doc, undefined, withoutFlow).keys()]).toEqual([
			"f",
		]);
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
});
