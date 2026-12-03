import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/canvas-sdk/doc";
import { describe, expect, it } from "vitest";

import type { TableState } from "../../../state/TableState";
import { calcTableTrailingEdges } from "../calcTableTrailingEdges";

offerTextMeasurement(createEstimateTextMeasurement());

/** A 2x2 table of 100px columns and 50px rows centered at (500, 400). */
const makeTable = (): TableState =>
	({
		id: "t-1",
		type: "table",
		cx: 500,
		cy: 400,
		width: 200,
		height: 100,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		strokeWidth: 1,
		columns: [{ width: 100 }, { width: 100 }],
		rows: [{ height: 50 }, { height: 50 }],
		text: {},
	}) as unknown as TableState;

describe("calcTableTrailingEdges", () => {
	it("puts the edges on the right and bottom of the table, full length", () => {
		const edges = calcTableTrailingEdges(makeTable());
		expect(edges.column).toEqual({
			from: { x: 600, y: 350 },
			to: { x: 600, y: 450 },
		});
		expect(edges.row).toEqual({
			from: { x: 400, y: 450 },
			to: { x: 600, y: 450 },
		});
	});
});
