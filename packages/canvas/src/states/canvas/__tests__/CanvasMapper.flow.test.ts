import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { settleFlows } from "@jiscribe/doc/ops/flow";
import { resolveDocDefinitions } from "@jiscribe/doc/plugin/resolveDocDefinitions";
import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../controllers/CanvasTypes";
import { createInitialControllerState } from "../../../controllers/reducer/createInitialControllerState";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../../controllers/registries/createCanvasRegistries";
import { resolveDocSnapshot } from "../../../controllers/utils/resolveDocSnapshot";
import type { FlowState } from "../../objects/primitives/flow/FlowState";
import {
	canvasToDoc,
	canvasToState,
	canvasToStateReusing,
} from "../CanvasMapper";

const registries = createTestRegistries();
const { objectMapper, objectContentResizer } = registries;

const paragraph = (id: string, text: string) => ({
	id,
	type: "text",
	x: 0,
	y: 0,
	text,
	fontSize: 16,
});

/**
 * A column holding two paragraphs, a turned rect and a group, its stored height and
 * child positions all stale: the parser derives nothing, so the mapper has to.
 */
const createFlowDoc = (firstText = "First paragraph"): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 80,
				y: 40,
				width: 400,
				height: 10,
				padding: 20,
				gap: 12,
				children: [
					paragraph("text-1", firstText),
					{
						id: "rect-1",
						type: "rect",
						x: 999,
						y: 999,
						width: 100,
						height: 40,
						rotation: 30,
					},
					{
						id: "group-1",
						type: "group",
						children: [
							{ id: "rect-2", type: "rect", x: 0, y: 0, width: 30, height: 30 },
							{
								id: "rect-3",
								type: "rect",
								x: 60,
								y: 20,
								width: 30,
								height: 30,
							},
						],
					},
					paragraph("text-2", "Second paragraph"),
				],
			},
			{ id: "rect-outside", type: "rect", x: 600, y: 0, width: 10, height: 10 },
		],
	}) as unknown as CanvasDoc;

/** What the doc layer settles the same document to. */
const settleOnDocSide = (doc: CanvasDoc): CanvasDoc => {
	const settled = structuredClone(doc);
	settleFlows(settled, resolveDocDefinitions(undefined));
	return settled;
};

/**
 * Every number rounded to 3 decimals: the canvas writes the precision a file
 * stores, the doc layer leaves the float tail its trigonometry produced.
 */
const roundNumbers = (value: unknown): unknown => {
	if (typeof value === "number") {
		return Math.round(value * 1000) / 1000;
	}
	if (Array.isArray(value)) {
		return value.map(roundNumbers);
	}
	if (typeof value === "object" && value !== null) {
		return Object.fromEntries(
			Object.entries(value).map(([key, field]) => [key, roundNumbers(field)]),
		);
	}
	return value;
};

const toState = (doc: CanvasDoc) =>
	canvasToState(doc, objectMapper, objectContentResizer);

const buildReusing = (state: CanvasControllerState, doc: CanvasDoc) =>
	canvasToStateReusing(doc, objectMapper, objectContentResizer, {
		referenceDoc: resolveDocSnapshot(state.history.present, objectMapper),
		committedObjects: state.history.present.source.objects,
		liveObjects: state.objects,
		remeasure: false,
	});

describe("CanvasMapper with a flow", () => {
	it("settles a flow it maps to what the doc layer settles the same document to", () => {
		const doc = createFlowDoc();

		expect(roundNumbers(canvasToDoc(toState(doc), objectMapper))).toEqual(
			roundNumbers(settleOnDocSide(doc)),
		);
	});

	it("derives the height and puts every child below the one before it", () => {
		const state = toState(createFlowDoc());
		const flow = state.objects["flow-1"] as FlowState;

		expect(flow.cy - flow.height / 2).toBe(40);
		expect(flow.height).toBeGreaterThan(10);
		expect(flow.childIds).toEqual(["text-1", "rect-1", "group-1", "text-2"]);
		expect(state.objects["text-1"]).toMatchObject({
			textLayout: "block",
			width: 360,
		});
	});

	it("builds the same state reusing the live one as it does from scratch", () => {
		const opened = createInitialControllerState(createFlowDoc(), registries);
		const editedDoc = createFlowDoc(
			"First paragraph, now long enough to wrap onto a second line of the column at least",
		);

		const { state } = buildReusing(opened, editedDoc);

		expect(state).toEqual(toState(editedDoc));
		// The paragraph grew, so what is stacked under it was moved, not reused.
		expect(state.objects["text-2"]).not.toBe(opened.objects["text-2"]);
		expect(state.objects["rect-outside"]).toBe(opened.objects["rect-outside"]);
	});

	it("keeps a flow it already holds settled, and everything in it, when the document did not change", () => {
		const settledDoc = canvasToDoc(toState(createFlowDoc()), objectMapper);
		const opened = createInitialControllerState(settledDoc, registries);

		const { state, isSameAsReference } = buildReusing(
			opened,
			structuredClone(settledDoc),
		);

		expect(isSameAsReference).toBe(true);
		for (const id of ["flow-1", "text-1", "rect-1", "group-1", "rect-2"]) {
			expect(state.objects[id]).toBe(opened.objects[id]);
		}
	});

	it("keeps the order of a flow's children and the place of one it cannot map through a round trip", () => {
		const withoutEllipse = createCanvasRegistries({
			objectTypes: ["flow", "text", "rect", "group"],
		});
		const doc = {
			version: 1,
			root: [
				{
					id: "flow-1",
					type: "flow",
					x: 0,
					y: 0,
					width: 400,
					children: [
						paragraph("text-1", "One"),
						{
							id: "ellipse-1",
							type: "ellipse",
							x: 0,
							y: 0,
							width: 50,
							height: 30,
						},
						paragraph("text-2", "Two"),
					],
				},
			],
		} as unknown as CanvasDoc;

		const state = canvasToState(
			doc,
			withoutEllipse.objectMapper,
			withoutEllipse.objectContentResizer,
		);
		const roundTripped = canvasToDoc(state, withoutEllipse.objectMapper);

		expect((state.objects["flow-1"] as FlowState).childIds).toEqual([
			"text-1",
			"text-2",
		]);
		expect(
			(
				roundTripped.root[0] as unknown as { children: { id: string }[] }
			).children.map(({ id }) => id),
		).toEqual(["text-1", "ellipse-1", "text-2"]);
		// Held as it was, untouched by the stack it takes no room in.
		expect(
			(roundTripped.root[0] as unknown as { children: unknown[] }).children[1],
		).toEqual((doc.root[0] as unknown as { children: unknown[] }).children[1]);
	});
});
