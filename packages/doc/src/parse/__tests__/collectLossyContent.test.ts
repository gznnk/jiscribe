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

	it("keeps a piece on one short line, whatever its key is", () => {
		const { details } = collectLossyContent(
			[lostWarning(`a\nb${"k".repeat(300)}`)],
			10,
		);
		expect(details).toEqual([`a b${"k".repeat(296)}…`]);
	});
});
