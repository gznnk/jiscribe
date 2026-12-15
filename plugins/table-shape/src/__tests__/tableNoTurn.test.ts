import { createCanvasRegistries } from "@jiscribe/canvas-sdk";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/canvas-sdk/doc";
import { describe, expect, it } from "vitest";

import { tablePlugin } from "../plugin";
import type { TableDoc } from "../schema/TableDoc";
import { tableToState } from "../state/TableMapper";
import { isValidTableState } from "../state/validateTableState";

// The mapper sizes the box from the cells' text (see calcTableLayout.test.ts).
offerTextMeasurement(createEstimateTextMeasurement());

const unturnedDoc = {
	id: "grid-1",
	type: "table",
	x: 40,
	y: 60,
	columns: [{ width: 120 }, { width: 90 }],
	rows: [{}],
	cells: [["項目", "担当"]],
} as unknown as TableDoc;

/**
 * A doc reaching the canvas without the parser (an initial doc, LOAD_DOCUMENT, an
 * external sync) can still carry a turn; the table's mapper does not read it
 * (TransformMapper).
 */
describe("a table doc handed to the canvas turned, without the parser", () => {
	const { objectMapper } = createCanvasRegistries({ plugins: [tablePlugin] });
	const turnedDoc = {
		...unturnedDoc,
		rotation: 180,
		flipX: true,
		flipY: true,
	} as TableDoc;

	it("maps to a state carrying no turn, centred where the unturned corner puts it", () => {
		const state = objectMapper.toState(turnedDoc);
		const unturned = tableToState(unturnedDoc);

		expect(state).toMatchObject({ cx: unturned.cx, cy: unturned.cy });
		expect(state).not.toHaveProperty("rotation");
		expect(state).not.toHaveProperty("scaleX");
		expect(state).not.toHaveProperty("scaleY");
	});

	it("writes back the same corner and none of the three", () => {
		const doc = objectMapper.toDoc(objectMapper.toState(turnedDoc));

		expect(doc).toMatchObject({ x: 40, y: 60 });
		expect(doc).not.toHaveProperty("rotation");
		expect(doc).not.toHaveProperty("flipX");
		expect(doc).not.toHaveProperty("flipY");
	});
});

describe("a table state carrying a stray turn", () => {
	const { objectMapper } = createCanvasRegistries({ plugins: [tablePlugin] });
	const state = tableToState(unturnedDoc);
	const strayTurn = { rotation: 90, scaleX: -1, scaleY: -1 };

	it("is still valid, the declaration rather than the fields deciding", () => {
		expect(isValidTableState(state)).toBe(true);
		expect(isValidTableState({ ...state, ...strayTurn })).toBe(true);
	});

	it("writes back none of it", () => {
		const doc = objectMapper.toDoc({ ...state, ...strayTurn });

		expect(doc).not.toHaveProperty("rotation");
		expect(doc).not.toHaveProperty("flipX");
		expect(doc).not.toHaveProperty("flipY");
	});
});
