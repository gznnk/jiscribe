import { describe, expect, it } from "vitest";

import { orderTopologically } from "../orderTopologically";

describe("orderTopologically", () => {
	it.each<[string, [number, number][], number[]]>([
		["keeps the order given where no edge asks for another", [], [0, 1, 2, 3]],
		["puts each node after those it hangs on", [[3, 0]], [1, 2, 3, 0]],
		[
			"takes the earliest node of those that may come next",
			[
				[2, 0],
				[2, 1],
				[3, 1],
			],
			[2, 0, 3, 1],
		],
		[
			"counts an edge given twice as one",
			[
				[1, 0],
				[1, 0],
			],
			[1, 0, 2, 3],
		],
		[
			"breaks a cycle at its earliest node",
			[
				[1, 2],
				[2, 1],
				[3, 0],
			],
			[3, 0, 1, 2],
		],
	])("%s", (_, edges, order) => {
		expect(orderTopologically(4, edges)).toEqual(order);
	});
});
