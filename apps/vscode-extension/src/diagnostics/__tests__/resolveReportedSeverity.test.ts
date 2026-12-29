import { createCanvasParser } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { listReportedDiagnostics } from "../listReportedDiagnostics";
import { resolveReportedSeverity } from "../resolveReportedSeverity";

const parser = createCanvasParser();

const rect = (over: Record<string, unknown> = {}) => ({
	id: "a",
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 60,
	...over,
});

/** How each diagnostic reported for a file whose `root` holds `objects` is marked. */
const reportedSeverities = (objects: unknown[]): string[] =>
	listReportedDiagnostics(
		parser.parse(JSON.stringify({ version: 1, root: objects })),
	).map(resolveReportedSeverity);

describe("resolveReportedSeverity", () => {
	it("marks a link dropped from a file that opens as a warning", () => {
		expect(
			reportedSeverities([
				rect({ text: [{ text: "docs", link: "https://<your-domain>/docs" }] }),
			]),
		).toEqual(["Warning"]);
	});

	it("marks what keeps the file from opening as an error", () => {
		expect(reportedSeverities([rect({ fill: "red;" })])).toEqual(["Error"]);
		expect(reportedSeverities([rect(), rect()])).toEqual(["Error"]);
	});
});
