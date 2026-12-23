import type { CanvasDoc } from "@jiscribe/doc";
import {
	advanceTextMeasurementGeneration,
	createEstimateTextMeasurement,
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../CanvasTypes";
import {
	applyActions,
	testReducerRegistries,
} from "../../../reducer/__tests__/support/dispatch";
import { rectDoc } from "../../../reducer/__tests__/support/fixtures";
import {
	LEAVE,
	docObject,
	docOf,
	frameDoc,
	insideFrame,
	nestedDocOf,
	nudge,
	openedOn,
	outerDoc,
	savedDoc,
	select,
} from "../../../reducer/__tests__/support/nestedCanvas";
import { pickDocumentFields } from "../../../utils/documentFields";
import { projectWholeFileState } from "../projectWholeFileState";
import { resolveExportOptions } from "../resolveExportOptions";

/**
 * The state a whole-file export is drawn and measured from: outside, the state
 * itself; inside a canvas object, what leaving it would put on the canvas.
 */

const project = (state: CanvasControllerState) =>
	projectWholeFileState(state, testReducerRegistries);

/** The document and the view of a state, which is all an export reads of one outside. */
const readDrawn = (state: ReturnType<typeof project>) => ({
	...pickDocumentFields(state),
	viewport: state.viewport,
	enteredCanvas: state.enteredCanvas,
});

const exportedDoc = (state: ReturnType<typeof project>): CanvasDoc => {
	const { source } = resolveExportOptions(
		state,
		testReducerRegistries.objectMapper,
		testReducerRegistries,
	).svgOptions;
	if (source === undefined) {
		throw new Error("no source was embedded");
	}
	return source;
};

describe("projectWholeFileState", () => {
	it("is the state itself outside", () => {
		const outside = openedOn(outerDoc());
		expect(project(outside)).toBe(outside);
	});

	it("is the document and the view leaving puts on the canvas, with the edits made inside", () => {
		const inside = applyActions(insideFrame(), nudge("inner-1"));
		const left = applyActions(inside, [LEAVE]);

		const projected = project(inside);

		expect(readDrawn(projected)).toEqual(readDrawn(left));
		expect(docObject(nestedDocOf(exportedDoc(projected)), "inner-1").x).toBe(1);
		expect(exportedDoc(projected)).toEqual(exportedDoc(left));
	});

	it("maps the view out unclamped, so what is on screen is what a viewport region takes", () => {
		const inside = insideFrame();
		const { scale } = inside.enteredCanvas!.fit;
		// An outer zoom of 40, past the end of the range outside
		const zoomedIn: CanvasControllerState = {
			...inside,
			viewport: { ...inside.viewport, zoom: 40 * scale },
		};
		const { minX, minY } = zoomedIn.viewport;

		const { viewport } = project(zoomedIn);

		expect(viewport.zoom).toBeCloseTo(40, 8);
		expect(viewport.minX).toBeCloseTo(
			minX * scale + inside.enteredCanvas!.fit.offsetX,
			8,
		);
		expect(viewport.minY).toBeCloseTo(
			minY * scale + inside.enteredCanvas!.fit.offsetY,
			8,
		);
	});

	it("leaves out what is not committed", () => {
		const previewing = applyActions(insideFrame(), [
			select("inner-1"),
			{
				type: "STYLE_INTENT",
				intent: { kind: "fill", color: "#ff0000" },
				commit: false,
			},
		]);
		expect(
			docObject(nestedDocOf(exportedDoc(project(previewing))), "inner-1").fill,
		).toBeUndefined();
	});

	it("stores nothing: the next save is what it would have been", () => {
		const inside = applyActions(insideFrame(), nudge("inner-1"));
		const docBefore = savedDoc(inside);
		project(inside);
		expect(savedDoc(inside)).toBe(docBefore);
	});

	describe("after a font landed inside", () => {
		let ratio = 0.5;

		beforeEach(() => {
			ratio = 0.5;
			resetTextMeasurementForTests();
			offerTextMeasurement({
				source: "renderer",
				createMeasurer: (font) => (text) => text.length * font.fontSize * ratio,
			});
		});

		// What vitest.setup.ts offers, put back for the tests after these.
		afterEach(() => {
			resetTextMeasurementForTests();
			offerTextMeasurement(createEstimateTextMeasurement());
		});

		it("holds the outer boxes as leaving measures them", () => {
			const inside = insideFrame(
				docOf(
					{
						id: "outer-group",
						type: "group",
						children: [
							{
								id: "outer-text",
								type: "text",
								x: 0,
								y: 0,
								text: "Arrives late",
							},
							rectDoc("outer-1", 0, 5),
						],
					},
					frameDoc("frame-1", docOf(rectDoc("inner-1", 0, 0))),
				),
			);
			ratio = 0.9;
			advanceTextMeasurementGeneration();
			const measured = applyActions(inside, [{ type: "REMEASURE_TEXT" }]);

			const { objects } = project(measured);

			const left = applyActions(measured, [LEAVE]);
			for (const id of ["outer-text", "outer-group"]) {
				expect(objects[id]).toEqual(left.objects[id]);
				expect(objects[id]).not.toEqual(
					measured.enteredCanvas!.outer.objects[id],
				);
			}
		});
	});
});
