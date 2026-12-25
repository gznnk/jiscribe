import { PageOnlyObjectTypes } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { toCanvasCapabilities } from "../capabilities";

describe("toCanvasCapabilities", () => {
	it("offers the types of a drawing, and neither type of a page document", () => {
		const { creatableObjectTypes, connectableObjectTypes } =
			toCanvasCapabilities([]);

		expect(creatableObjectTypes).toContain("rect");
		expect(connectableObjectTypes).toContain("rect");
		for (const type of PageOnlyObjectTypes) {
			expect(creatableObjectTypes).not.toContain(type);
			expect(connectableObjectTypes).not.toContain(type);
		}
	});
});
