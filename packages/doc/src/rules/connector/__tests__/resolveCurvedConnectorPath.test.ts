import { describe, expect, it } from "vitest";

import type { EndpointOwner } from "../../../model/objects/connector/EndpointOwner";
import { resolveConnectorEnds } from "../resolveConnectorEnds";
import type { ConnectorPathFields } from "../resolveConnectorEnds";
import { resolveCurvedConnectorPath } from "../resolveCurvedConnectorPath";

/** A 100x60 frame centered at (cx, cy), rotated by `rotation` degrees. */
const frameShape = (
	id: string,
	cx: number,
	cy: number,
	rotation = 0,
): EndpointOwner =>
	({
		id,
		type: "rect",
		cx,
		cy,
		width: 100,
		height: 60,
		rotation,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as EndpointOwner;

const resolve = (
	connector: ConnectorPathFields,
	sourceOwner: EndpointOwner | null,
	targetOwner: EndpointOwner | null,
) => {
	const sourceShape = { owner: sourceOwner };
	const targetShape = { owner: targetOwner };
	const ends = resolveConnectorEnds(connector, sourceShape, targetShape);
	if (ends === null) {
		throw new Error("ends do not resolve");
	}
	return {
		ends,
		curve: resolveCurvedConnectorPath(
			connector,
			ends,
			connector.points ?? [],
			sourceShape,
			targetShape,
		),
	};
};

describe("resolveCurvedConnectorPath", () => {
	it("leaves a rotated shape's side perpendicular to it, not along the nearest axis", () => {
		const { ends, curve } = resolve(
			{
				source: {
					owner: { id: "a" },
					anchor: { kind: "edge", side: "right", t: 0.5 },
				},
				target: { anchor: { kind: "free", point: { x: 600, y: 200 } } },
				routing: "curved",
			},
			frameShape("a", 200, 200, 30),
			null,
		);
		const [span] = curve?.spans ?? [];
		const pullX = span.control1.x - ends.source.x;
		const pullY = span.control1.y - ends.source.y;
		expect(Math.atan2(pullY, pullX)).toBeCloseTo(Math.PI / 6, 10);
	});

	it("aims a center anchor and a free end at each other: a straight line", () => {
		const { ends, curve } = resolve(
			{
				source: { owner: { id: "a" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 500, y: 400 } } },
				routing: "curved",
			},
			frameShape("a", 200, 200),
			null,
		);
		const dx = ends.target.x - ends.source.x;
		const dy = ends.target.y - ends.source.y;
		for (const point of curve?.spanPoints[0] ?? []) {
			const cross =
				(point.x - ends.source.x) * dy - (point.y - ends.source.y) * dx;
			expect(cross).toBeCloseTo(0, 6);
		}
	});

	it("passes through every stored vertex, one span each side", () => {
		const points = [
			{ x: 400, y: 100 },
			{ x: 500, y: 300 },
		];
		const { curve } = resolve(
			{
				source: {
					owner: { id: "a" },
					anchor: { kind: "connectPoint", id: "rightCenter" },
				},
				target: { anchor: { kind: "free", point: { x: 700, y: 200 } } },
				routing: "curved",
				points,
			},
			frameShape("a", 200, 200),
			null,
		);
		expect(curve?.spans).toHaveLength(3);
		expect(curve?.spans[0].p3).toEqual(points[0]);
		expect(curve?.spans[1].p3).toEqual(points[1]);
	});

	it("gives none for a line not drawn curved", () => {
		const shape = frameShape("a", 200, 200);
		const owned = {
			owner: { id: "a" },
			anchor: { kind: "connectPoint", id: "rightCenter" },
		} as const;
		expect(
			resolve(
				{
					source: owned,
					target: { anchor: { kind: "free", point: { x: 500, y: 200 } } },
					routing: "straight",
				},
				shape,
				null,
			).curve,
		).toBe(null);
		// A self-loop carrying curved is drawn at right angles.
		expect(
			resolve(
				{
					source: owned,
					target: {
						owner: { id: "a" },
						anchor: { kind: "connectPoint", id: "bottomCenter" },
					},
					routing: "curved",
				},
				shape,
				shape,
			).curve,
		).toBe(null);
	});
});
