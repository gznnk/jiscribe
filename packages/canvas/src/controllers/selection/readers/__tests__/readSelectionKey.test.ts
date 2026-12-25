import { describe, expect, it } from "vitest";

import { selectionOf } from "../../__tests__/support/selectionOf";
import type { ObjectPartSelection } from "../../CanvasSelection";
import { readSelectionKey } from "../readSelectionKey";

const cellOf = (id: string): ObjectPartSelection => ({
	kind: "cell",
	ranges: [{ anchorId: id, focusId: id }],
});

describe("readSelectionKey", () => {
	it("is the same for a selection restated in new references", () => {
		expect(readSelectionKey(selectionOf(["a", "b"], cellOf("c")))).toBe(
			readSelectionKey(selectionOf(["a", "b"], cellOf("c"))),
		);
	});

	it("is another for other objects, another order and another part", () => {
		const keys = [
			selectionOf(["a"]),
			selectionOf(["a", "b"]),
			selectionOf(["b", "a"]),
			selectionOf(["a"], cellOf("c")),
			selectionOf(["a"], cellOf("d")),
		].map(readSelectionKey);
		expect(new Set(keys).size).toBe(keys.length);
	});
});
