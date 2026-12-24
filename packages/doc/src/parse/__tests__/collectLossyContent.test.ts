import { describe, expect, it } from "vitest";

import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { collectLossyContent } from "../collectLossyContent";

const lostWarning = (path: string): SemanticDiagnostic => ({
	path,
	message: "dropped",
	severity: "warning",
});

const lostWarnings = (count: number): SemanticDiagnostic[] =>
	Array.from({ length: count }, (_, index) => lostWarning(`root[${index}]`));

/** The one line made of a path whose own length is given; ": dropped" adds 9. */
const lineOf = (path: string): string =>
	collectLossyContent([lostWarning(path)], 10).details[0];

describe("collectLossyContent", () => {
	it("lists what a save loses, and leaves out what it writes back as it was", () => {
		expect(
			collectLossyContent(
				[
					lostWarning("root[0].zz"),
					{ ...lostWarning("root[1].type"), keptOnSave: true },
					lostWarning(""),
				],
				10,
			),
		).toEqual({ count: 2, details: ["root[0].zz: dropped", "dropped"] });
	});

	it("is empty when nothing is lost", () => {
		expect(collectLossyContent([], 10)).toEqual({ count: 0, details: [] });
	});

	it("lists every piece up to the host's limit", () => {
		const { count, details } = collectLossyContent(lostWarnings(3), 3);
		expect(count).toBe(3);
		expect(details).toHaveLength(3);
	});

	it("leaves the last line free once there are more than the limit", () => {
		expect(collectLossyContent(lostWarnings(4), 3)).toEqual({
			count: 4,
			details: ["root[0]: dropped", "root[1]: dropped"],
		});
	});

	it("lists none of several with room for one line only", () => {
		expect(collectLossyContent(lostWarnings(2), 1)).toEqual({
			count: 2,
			details: [],
		});
	});

	it("keeps a line of 300 characters and cuts a longer one to that, ellipsis included", () => {
		expect(lineOf("k".repeat(291))).toBe(`${"k".repeat(291)}: dropped`);
		expect(lineOf("k".repeat(292))).toBe(`${"k".repeat(292)}: dropp…`);
	});

	it("does not cut a surrogate pair in half", () => {
		expect(lineOf(`${"k".repeat(298)}😀`)).toBe(`${"k".repeat(298)}…`);
		expect(lineOf(`${"k".repeat(297)}😀`)).toBe(`${"k".repeat(297)}😀…`);
	});

	it("puts a line break in a key on the same line", () => {
		expect(lineOf("root[0].a\r\nb\nc")).toBe("root[0].a b c: dropped");
	});
});
