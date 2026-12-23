import type { BoundingBox } from "@jiscribe/geometry";
import { describe, it, expect } from "vitest";

import { listObjectBBoxEntries } from "../../../../../utils/extent/listObjectBBoxEntries";
import { collectIdsInArea } from "../collectIdsInArea";

const bbox = (
	left: number,
	top: number,
	right: number,
	bottom: number,
): BoundingBox => ({ left, top, right, bottom });

describe("collectIdsInArea", () => {
	it("returns [] when there are no bboxes", () => {
		expect(collectIdsInArea([], 0, 0, 100, 100)).toEqual([]);
	});

	it("includes objects fully contained within the area", () => {
		const bboxEntries = listObjectBBoxEntries({ r: bbox(30, 30, 70, 70) });
		expect(collectIdsInArea(bboxEntries, 0, 0, 100, 100)).toContain("r");
	});

	it("excludes objects that partially overflow (past the right edge)", () => {
		const bboxEntries = listObjectBBoxEntries({ r: bbox(70, 30, 110, 70) });
		expect(collectIdsInArea(bboxEntries, 0, 0, 100, 100)).not.toContain("r");
	});

	it("excludes objects entirely outside the area", () => {
		const bboxEntries = listObjectBBoxEntries({ r: bbox(180, 180, 220, 220) });
		expect(collectIdsInArea(bboxEntries, 0, 0, 100, 100)).not.toContain("r");
	});

	it("includes when the bbox edge exactly touches the area boundary", () => {
		const bboxEntries = listObjectBBoxEntries({ r: bbox(0, 0, 100, 100) });
		expect(collectIdsInArea(bboxEntries, 0, 0, 100, 100)).toContain("r");
	});

	it("returns only the in-area objects when in- and out-of-area are mixed", () => {
		const bboxEntries = listObjectBBoxEntries({
			inside: bbox(30, 30, 70, 70),
			outside: bbox(180, 180, 220, 220),
		});
		const result = collectIdsInArea(bboxEntries, 0, 0, 100, 100);
		expect(result).toEqual(["inside"]);
	});

	it("returns the hits in the order of the entries", () => {
		const bboxEntries = [
			{ id: "b", bbox: bbox(60, 60, 70, 70) },
			{ id: "outside", bbox: bbox(180, 180, 220, 220) },
			{ id: "10", bbox: bbox(10, 10, 20, 20) },
			{ id: "a", bbox: bbox(30, 30, 40, 40) },
		];
		expect(collectIdsInArea(bboxEntries, 0, 0, 100, 100)).toEqual([
			"b",
			"10",
			"a",
		]);
	});
});
