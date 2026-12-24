import { describe, expect, it } from "vitest";

import { checkNestingDepth, MAX_NESTING_DEPTH } from "../checkNestingDepth";

/** An object holding an object and so on, `depth` levels in all. */
const nestObjects = (depth: number): unknown => {
	let value: unknown = 1;
	for (let i = 0; i < depth; i++) {
		value = { k: value };
	}
	return value;
};

/** Arrays inside one another, `depth` levels in all. */
const nestArrays = (depth: number): unknown => {
	let value: unknown = 1;
	for (let i = 0; i < depth; i++) {
		value = [value];
	}
	return value;
};

/** A document key's value sits one level below the document. */
const KEY_DEPTH_LIMIT = MAX_NESTING_DEPTH - 1;
/** A `root` entry sits below the document and the `root` array. */
const ENTRY_DEPTH_LIMIT = MAX_NESTING_DEPTH - 2;

describe("checkNestingDepth", () => {
	it.each([
		["objects", nestObjects],
		["arrays", nestArrays],
	])("accepts %s nested to exactly the limit", (_kind, nest) => {
		expect(
			checkNestingDepth({
				root: [nest(ENTRY_DEPTH_LIMIT)],
				meta: nest(KEY_DEPTH_LIMIT),
			}),
		).toEqual([]);
	});

	it.each([
		["objects", nestObjects],
		["arrays", nestArrays],
	])("reports %s one level past the limit", (_kind, nest) => {
		const diagnostics = checkNestingDepth({
			root: [1, nest(ENTRY_DEPTH_LIMIT + 1)],
			meta: nest(KEY_DEPTH_LIMIT + 1),
		});
		expect(diagnostics.map(({ path }) => path)).toEqual(["root[1]", "meta"]);
		for (const diagnostic of diagnostics) {
			// Not in the JSON schema, so a host deferring to it still has to show this
			expect(diagnostic).toMatchObject({
				severity: "error",
				beyondSchema: true,
				message: expect.stringContaining(`${MAX_NESTING_DEPTH} levels`),
			});
		}
	});

	it("names the root entry by its id when it has one", () => {
		const deep = nestObjects(ENTRY_DEPTH_LIMIT);
		const diagnostics = checkNestingDepth({
			root: [
				{ id: "g1", deep },
				{ id: "", deep },
				{ id: 3, deep },
			],
		});
		expect(diagnostics.map(({ path, id }) => ({ path, id }))).toEqual([
			{ path: "root[0]", id: "g1" },
			{ path: "root[1]", id: undefined },
			{ path: "root[2]", id: undefined },
		]);
	});

	it("reports a root that is no array at the key itself", () => {
		expect(
			checkNestingDepth({ root: nestObjects(KEY_DEPTH_LIMIT + 1) }).map(
				({ path }) => path,
			),
		).toEqual(["root"]);
	});

	it("leaves a document that is not an object to checkStructure", () => {
		expect(checkNestingDepth(nestArrays(MAX_NESTING_DEPTH + 1))).toEqual([]);
		expect(checkNestingDepth("text")).toEqual([]);
		expect(checkNestingDepth(null)).toEqual([]);
	});
});
