import { describe, expect, it } from "vitest";

import { validatePageDoc } from "../validatePageDoc";

describe("validatePageDoc", () => {
	it("takes a page saying nothing of its headings, and either answer", () => {
		expect(validatePageDoc({}, "root[0]")).toEqual([]);
		expect(validatePageDoc({ headingNumbers: true }, "root[0]")).toEqual([]);
		expect(validatePageDoc({ headingNumbers: false }, "root[0]")).toEqual([]);
	});

	it.each(["true", 1, null])(
		"refuses %s for `headingNumbers`",
		(headingNumbers) => {
			expect(validatePageDoc({ headingNumbers }, "root[0]")).toEqual([
				{
					path: "root[0].headingNumbers",
					message: "must be a boolean",
					severity: "error",
				},
			]);
		},
	);

	it("leaves the children to checkStructure, which walks the tree", () => {
		expect(validatePageDoc({ children: "text" }, "root[0]")).toEqual([]);
	});
});
