import { GEOMETRY_MAGNITUDE_MAX } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { CANVAS_TOOL_PROMPT } from "../prompt";

describe("CANVAS_TOOL_PROMPT", () => {
	// The guide's part is hand-written, so the bound is spelled out there again.
	it("states the coordinate bound the tools hold a document to", () => {
		expect(CANVAS_TOOL_PROMPT).toContain(
			`±${GEOMETRY_MAGNITUDE_MAX.toLocaleString("en-US")} px`,
		);
	});
});
