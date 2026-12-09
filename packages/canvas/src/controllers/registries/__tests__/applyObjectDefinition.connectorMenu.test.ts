import { describe, expect, it } from "vitest";

import { BUILTIN_OBJECT_DEFINITIONS } from "../applyObjectDefinition";

describe("connector menu", () => {
	it("offers its label no vertical alignment row, a pathLabel text taking no verticalAlign", () => {
		const textSection = BUILTIN_OBJECT_DEFINITIONS.connector.menu?.find(
			(section) => section.id === "text",
		);
		const alignmentItem = textSection?.items.find(
			(item) => item.type === "textAlignment",
		);
		expect(alignmentItem).toEqual({ type: "textAlignment", vertical: false });
	});
});
