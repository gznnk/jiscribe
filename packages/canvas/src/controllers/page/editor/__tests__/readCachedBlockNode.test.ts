import { describe, expect, it } from "vitest";

import { createParagraph } from "../../__tests__/support/createPageDoc";
import { readCachedBlockNode } from "../readCachedBlockNode";

describe("readCachedBlockNode", () => {
	it("converts a block once, whatever version of the page it comes in", () => {
		const paragraph = createParagraph("p1", { text: "one" });
		expect(readCachedBlockNode(paragraph)).toBe(readCachedBlockNode(paragraph));
	});

	it("answers for the object, not for its id", () => {
		const paragraph = createParagraph("p1", { text: "one" });
		const edited = createParagraph("p1", { text: "two" });
		expect(readCachedBlockNode(paragraph).textContent).toBe("one");
		expect(readCachedBlockNode(edited).textContent).toBe("two");
	});
});
