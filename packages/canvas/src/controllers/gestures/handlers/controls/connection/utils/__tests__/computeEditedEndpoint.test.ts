import { type EndpointRef, toEquivalentEdgeAnchor } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../../../../states/objects/connector/ConnectorState";
import { computeEditedEndpoint } from "../computeEditedEndpoint";

const free = (x: number, y: number): EndpointRef => ({
	anchor: { kind: "free", point: { x, y } },
});

const baseConnector = (): ConnectorState =>
	({
		id: "c1",
		type: "connector",
		points: [{ x: 5, y: 5 }],
		source: free(0, 0),
		target: free(10, 10),
	}) as unknown as ConnectorState;

/** A rect object with an unrotated, unscaled frame (center 100,100 / width 40 / height 20). */
const rectFrame = {
	id: "rect-1",
	type: "rect",
	cx: 100,
	cy: 100,
	width: 40,
	height: 20,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
} as unknown as ObjectState;

/**
 * A rect roomy enough (center 200,200 / width 200 / height 100) that positions
 * along its edges sit clear of both the edge midpoints and the center.
 */
const roomyRectFrame = {
	id: "roomy-1",
	type: "rect",
	cx: 200,
	cy: 200,
	width: 200,
	height: 100,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
} as unknown as ObjectState;

describe("computeEditedEndpoint", () => {
	it("makes target a free anchor at the cursor position when there is no hover target", () => {
		const result = computeEditedEndpoint(
			baseConnector(),
			"target",
			{ x: 80, y: 80 },
			null,
		);
		expect(result.target.anchor).toEqual({
			kind: "free",
			point: { x: 80, y: 80 },
		});
		// The fixed side (source) and waypoints are preserved
		expect(result.source).toEqual(free(0, 0));
		expect(result.points).toEqual([{ x: 5, y: 5 }]);
	});

	it("rounds free anchor coordinates by PRECISION.COORDINATE", () => {
		const result = computeEditedEndpoint(
			baseConnector(),
			"target",
			{ x: 12.123456, y: 9.987654 },
			null,
		);
		expect(result.target.anchor).toEqual({
			kind: "free",
			point: { x: 12.1235, y: 9.9877 },
		});
	});

	it("owner-connects to the nearest anchor when there is a hover target", () => {
		const result = computeEditedEndpoint(
			baseConnector(),
			"target",
			{ x: 100, y: 118 }, // just outside the frame's bottom edge midpoint
			{ id: "rect-1", object: rectFrame },
		);
		expect(result.target).toEqual({
			owner: { id: "rect-1" },
			anchor: { kind: "connectPoint", id: "bottomCenter" },
		});
	});

	it("owner-connects to a free position on an edge away from the named anchors", () => {
		const result = computeEditedEndpoint(
			baseConnector(),
			"target",
			{ x: 260, y: 245 }, // near the bottom edge but clear of every named anchor
			{ id: "roomy-1", object: roomyRectFrame },
		);
		expect(result.target).toEqual({
			owner: { id: "roomy-1" },
			anchor: { kind: "edge", side: "bottom", t: 0.8 },
		});
	});

	it("leaves target unchanged when source is the edit target", () => {
		const result = computeEditedEndpoint(
			baseConnector(),
			"source",
			{ x: 1, y: 2 },
			null,
		);
		expect(result.source.anchor).toEqual({
			kind: "free",
			point: { x: 1, y: 2 },
		});
		expect(result.target).toEqual(free(10, 10));
	});

	describe("self-loop (same object as the fixed side)", () => {
		// A connector whose fixed source is already connected to rect-1's bottomCenter.
		const selfLoopBase = (): ConnectorState =>
			({
				id: "c1",
				type: "connector",
				points: [],
				source: {
					owner: { id: "rect-1" },
					anchor: { kind: "connectPoint", id: "bottomCenter" },
				},
				target: free(10, 10),
			}) as unknown as ConnectorState;

		const fixedSource: EndpointRef = {
			owner: { id: "rect-1" },
			anchor: { kind: "connectPoint", id: "bottomCenter" },
		};

		it("does not select the fixed side's anchor when returning to the same object as the fixed side", () => {
			// The cursor sits on the bottom edge midpoint, where bottomCenter would normally
			// win; it is the fixed side, so a different anchor is chosen.
			const result = computeEditedEndpoint(
				selfLoopBase(),
				"target",
				{ x: 100, y: 112 },
				{ id: "rect-1", object: rectFrame },
				fixedSource,
			);
			expect(result.target.owner).toEqual({ id: "rect-1" });
			const anchor = result.target.anchor;
			if (anchor.kind === "connectPoint") {
				expect(anchor.id).not.toBe("bottomCenter");
			}
		});

		it("keeps a free position clear of the point the fixed edge midpoint stands on", () => {
			// The cursor rounds to bottom / 0.5 — the very place bottomCenter resolves to —
			// so the ratio is pushed off it rather than landing on the fixed end.
			const result = computeEditedEndpoint(
				selfLoopBase(),
				"target",
				{ x: 100, y: 200 },
				{ id: "rect-1", object: rectFrame },
				fixedSource,
			);
			expect(result.target.anchor).toEqual({
				kind: "edge",
				side: "bottom",
				t: 0.55,
			});
		});

		it("does not select center in a self-loop (a cursor near the center lands on an edge instead)", () => {
			const result = computeEditedEndpoint(
				selfLoopBase(),
				"target",
				{ x: 100, y: 100 }, // near the shape center
				{ id: "rect-1", object: rectFrame },
				fixedSource,
			);
			expect(result.target.anchor.kind).not.toBe("center");
		});

		it("exclusion does not apply when connecting to a different object (picks the nearest as-is)", () => {
			const other = { ...rectFrame, id: "rect-2" } as unknown as ObjectState;
			const result = computeEditedEndpoint(
				selfLoopBase(),
				"target",
				{ x: 100, y: 112 },
				{ id: "rect-2", object: other },
				fixedSource,
			);
			expect(result.target).toEqual({
				owner: { id: "rect-2" },
				anchor: { kind: "connectPoint", id: "bottomCenter" },
			});
		});

		describe("with the fixed side on the center", () => {
			const centerSource: EndpointRef = {
				owner: { id: "roomy-1" },
				anchor: { kind: "center" },
			};
			const centerBase = (): ConnectorState => ({
				...baseConnector(),
				source: centerSource,
			});
			const dropTargetAt = (cursor: { x: number; y: number }): ConnectorState =>
				computeEditedEndpoint(
					centerBase(),
					"target",
					cursor,
					{ id: "roomy-1", object: roomyRectFrame },
					centerSource,
				);

			it("moves the fixed side to the edge across from the dragged end", () => {
				const result = dropTargetAt({ x: 200, y: 152 });

				expect(result.target.anchor).toEqual({
					kind: "connectPoint",
					id: "topCenter",
				});
				expect(result.source).toEqual({
					owner: { id: "roomy-1" },
					anchor: { kind: "connectPoint", id: "bottomCenter" },
				});
			});

			it("puts the two ends on different sides for a drop on the middle of the shape", () => {
				const result = dropTargetAt({ x: 200, y: 200 });

				const sides = [result.source, result.target].map(
					({ anchor }) => toEquivalentEdgeAnchor(anchor)?.side,
				);
				expect(sides).not.toContain(undefined);
				expect(sides[0]).not.toBe(sides[1]);
			});

			it("moves the target when the source is the dragged end", () => {
				const result = computeEditedEndpoint(
					{ ...baseConnector(), target: centerSource },
					"source",
					{ x: 200, y: 152 },
					{ id: "roomy-1", object: roomyRectFrame },
					centerSource,
				);

				expect(result.target.anchor).toEqual({
					kind: "connectPoint",
					id: "bottomCenter",
				});
			});

			it("leaves the center alone while the cursor is off the shape", () => {
				const result = computeEditedEndpoint(
					centerBase(),
					"target",
					{ x: 600, y: 600 },
					null,
					centerSource,
				);

				expect(result.source).toBe(centerSource);
			});
		});
	});
});
