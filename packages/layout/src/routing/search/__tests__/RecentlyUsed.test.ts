import { describe, expect, it } from "vitest";

import { RecentlyUsed } from "../RecentlyUsed";

/** A list of size 10 at the most, with a value of each size given kept in turn under its key. */
const keepAll = (
	sizes: readonly (readonly [string, number])[],
): RecentlyUsed<string> => {
	const kept = new RecentlyUsed<string>(10);
	for (const [key, size] of sizes) {
		kept.keep(key, `${key} of ${size}`, size);
	}
	return kept;
};

describe("RecentlyUsed", () => {
	it("gives back what is kept under a key, and undefined for any other", () => {
		const kept = keepAll([["a", 3]]);

		expect(kept.use("a")).toBe("a of 3");
		expect(kept.use("b")).toBeUndefined();
	});

	it("drops the ones used longest ago, and no more than the next needs", () => {
		const kept = keepAll([
			["a", 3],
			["b", 3],
			["c", 3],
			["d", 1],
		]);
		kept.use("a");
		kept.keep("e", "e of 5", 5);

		expect(["a", "b", "c", "d", "e"].map((key) => kept.use(key))).toEqual([
			"a of 3",
			undefined,
			undefined,
			"d of 1",
			"e of 5",
		]);
	});

	it("keeps one past the limit by itself, until the next", () => {
		const kept = keepAll([
			["a", 3],
			["large", 11],
		]);

		expect(kept.use("a")).toBeUndefined();
		expect(kept.use("large")).toBe("large of 11");

		kept.keep("b", "b of 1", 1);

		expect(kept.use("large")).toBeUndefined();
		expect(kept.use("b")).toBe("b of 1");
	});

	it("takes the size of a value kept again under its key in place of the one before", () => {
		const kept = keepAll([
			["a", 6],
			["b", 4],
			["a", 2],
			["c", 4],
		]);

		expect(["a", "b", "c"].map((key) => kept.use(key))).toEqual([
			"a of 2",
			"b of 4",
			"c of 4",
		]);
	});
});
