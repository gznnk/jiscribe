import { createCanvasParser } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { listReportedDiagnostics } from "../listReportedDiagnostics";

const parser = createCanvasParser();

const rect = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 60,
	...over,
});

/** The paths reported for a file whose `root` holds `objects`. */
const reportedPaths = (objects: unknown[]): string[] =>
	listReportedDiagnostics(
		parser.parse(JSON.stringify({ version: 1, root: objects })),
	).map(({ path }) => path);

describe("listReportedDiagnostics", () => {
	it("reports a link dropped for what only a URL parser finds", () => {
		expect(
			reportedPaths([
				rect("a", {
					text: [{ text: "docs", link: "https://<your-domain>/docs" }],
				}),
			]),
		).toEqual(["root[0].text[0].link"]);
	});

	it("leaves out a warning the schema marks in the file too", () => {
		expect(
			reportedPaths([
				rect("a", {
					textAlign: "justify",
					text: [{ text: "docs", link: "docs/setup.md" }],
				}),
			]),
		).toEqual([]);
	});

	it("reports a structure error only where the schema cannot", () => {
		expect(reportedPaths([rect("a", { fill: "red;" })])).toEqual([
			"root[0].fill",
		]);
		expect(reportedPaths([rect("a", { width: "wide" })])).toEqual([]);
	});

	it("reports every semantic error", () => {
		expect(reportedPaths([rect("a"), rect("a")])).toEqual(["root[1]"]);
	});

	it("leaves broken JSON to the JSON language service", () => {
		expect(listReportedDiagnostics(parser.parse("{"))).toEqual([]);
	});
});
