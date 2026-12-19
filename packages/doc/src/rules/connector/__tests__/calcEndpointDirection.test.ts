import { describe, expect, it } from "vitest";

import type { EndpointOwner } from "../../../model/objects/connector/EndpointOwner";
import type { ExtraConnectPoint } from "../../../model/objects/connector/ExtraConnectPoint";
import {
	calcEndpointDirection,
	calcEndpointOutwardVector,
} from "../calcEndpointDirection";

/** A 100x60 frame centered at (200, 200), rotated by `rotation` degrees. */
const frameShape = (rotation = 0, scaleX = 1, scaleY = 1): EndpointOwner =>
	({
		id: "shape",
		type: "rect",
		cx: 200,
		cy: 200,
		width: 100,
		height: 60,
		rotation,
		scaleX,
		scaleY,
	}) as unknown as EndpointOwner;

const origin = { x: 0, y: 0 };
// A `toward` that, used as the fallback, points left of `origin`.
const towardLeft = { x: -10, y: 1 };

const TAIL: ExtraConnectPoint = {
	id: "tail",
	point: { x: 0, y: 30 },
	direction: { x: 0, y: 1 },
};

describe("calcEndpointDirection", () => {
	it("takes an edge anchor's side normal, ignoring where the line goes next", () => {
		expect(
			calcEndpointDirection(
				{ kind: "edge", side: "top", t: 0.2 },
				origin,
				{ x: 0, y: 500 },
				frameShape(),
			),
		).toBe("up");
	});

	it("turns an edge anchor's normal with the shape's rotation", () => {
		expect(
			calcEndpointDirection(
				{ kind: "edge", side: "top", t: 0.5 },
				origin,
				towardLeft,
				frameShape(90),
			),
		).toBe("right");
	});

	it("takes a built-in connect point's normal, flipped with the shape", () => {
		expect(
			calcEndpointDirection(
				{ kind: "connectPoint", id: "rightCenter" },
				origin,
				{ x: 10, y: 0 },
				frameShape(0, -1, 1),
			),
		).toBe("left");
	});

	it("takes a declared extra connect point's direction", () => {
		expect(
			calcEndpointDirection(
				{ kind: "connectPoint", id: "tail" },
				origin,
				towardLeft,
				frameShape(),
				[TAIL],
			),
		).toBe("down");
	});

	it("falls back to the direction toward the next point for a connect point the shape does not declare", () => {
		expect(
			calcEndpointDirection(
				{ kind: "connectPoint", id: "tail" },
				origin,
				towardLeft,
				frameShape(),
				[{ ...TAIL, id: "head" }],
			),
		).toBe("left");
		expect(
			calcEndpointDirection(
				{ kind: "connectPoint", id: "tail" },
				origin,
				towardLeft,
				frameShape(),
			),
		).toBe("left");
	});

	it("falls back to the direction toward the next point for a center or free anchor", () => {
		expect(
			calcEndpointDirection(
				{ kind: "center" },
				origin,
				{ x: 1, y: -10 },
				frameShape(),
			),
		).toBe("up");
		expect(
			calcEndpointDirection(
				{ kind: "free", point: origin },
				origin,
				{ x: 1, y: 10 },
				null,
			),
		).toBe("down");
	});

	it("falls back when the owner is missing or is not a frame", () => {
		const anchor = { kind: "edge", side: "top", t: 0.5 } as const;
		expect(calcEndpointDirection(anchor, origin, towardLeft, undefined)).toBe(
			"left",
		);
		const polyline = {
			id: "poly",
			type: "polyline",
			points: [],
		} as unknown as EndpointOwner;
		expect(calcEndpointDirection(anchor, origin, towardLeft, polyline)).toBe(
			"left",
		);
	});
});

describe("calcEndpointOutwardVector", () => {
	it("keeps a rotated edge's normal unsnapped", () => {
		const vector = calcEndpointOutwardVector(
			{ kind: "edge", side: "right", t: 0.5 },
			frameShape(30),
		);
		expect(vector?.x).toBeCloseTo(Math.cos(Math.PI / 6), 10);
		expect(vector?.y).toBeCloseTo(Math.sin(Math.PI / 6), 10);
	});

	it("keeps a rotated connect point's normal unsnapped", () => {
		const vector = calcEndpointOutwardVector(
			{ kind: "connectPoint", id: "topCenter" },
			frameShape(30),
		);
		expect(vector?.x).toBeCloseTo(Math.sin(Math.PI / 6), 10);
		expect(vector?.y).toBeCloseTo(-Math.cos(Math.PI / 6), 10);
	});

	it("takes a declared extra connect point's vector as declared", () => {
		const diagonal: ExtraConnectPoint = {
			id: "diagonal",
			point: { x: 0, y: 0 },
			direction: { x: 3, y: 4 },
		};
		expect(
			calcEndpointOutwardVector(
				{ kind: "connectPoint", id: "diagonal" },
				frameShape(),
				[diagonal],
			),
		).toEqual({ x: 3, y: 4 });
	});

	it("gives none for a center or free anchor, an undeclared id or a missing owner", () => {
		expect(calcEndpointOutwardVector({ kind: "center" }, frameShape())).toBe(
			null,
		);
		expect(
			calcEndpointOutwardVector({ kind: "free", point: origin }, frameShape()),
		).toBe(null);
		expect(
			calcEndpointOutwardVector(
				{ kind: "connectPoint", id: "nowhere" },
				frameShape(),
			),
		).toBe(null);
		expect(
			calcEndpointOutwardVector(
				{ kind: "edge", side: "top", t: 0.5 },
				undefined,
			),
		).toBe(null);
	});

	it("reads an owner of a type without turnAndFlip as unturned, turn fields or none", () => {
		const unturned = (fields: object): EndpointOwner =>
			({
				id: "grid",
				type: "grid",
				features: {
					type: "grid",
					geometry: "rect",
					transform: { aspectLock: true },
				},
				cx: 200,
				cy: 200,
				width: 100,
				height: 60,
				...fields,
			}) as unknown as EndpointOwner;
		const rightEdge = { kind: "edge", side: "right", t: 0.5 } as const;

		expect(calcEndpointOutwardVector(rightEdge, unturned({}))).toEqual({
			x: 1,
			y: 0,
		});
		expect(
			calcEndpointOutwardVector(
				rightEdge,
				unturned({ rotation: 90, scaleX: -1, scaleY: 1 }),
			),
		).toEqual({ x: 1, y: 0 });
	});
});
