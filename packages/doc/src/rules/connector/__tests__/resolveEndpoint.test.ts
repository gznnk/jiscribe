import type { TransformedFrame } from "@jiscribe/geometry";
import { describe, it, expect } from "vitest";

import type { ExtraConnectPoint } from "../../../model/objects/connector/ExtraConnectPoint";
import type { EndpointRef } from "../../../model/objects/types/EndpointRef";
import { resolveEndpoint } from "../resolveEndpoint";

const freeEndpoint = (x: number, y: number): EndpointRef =>
	({ anchor: { kind: "free", point: { x, y } } }) as EndpointRef;

const centerEndpoint = (): EndpointRef =>
	({
		owner: { id: "obj-1" },
		anchor: { kind: "center" },
	}) as EndpointRef;

const connectPointEndpoint = (id: string): EndpointRef =>
	({
		owner: { id: "obj-1" },
		anchor: { kind: "connectPoint", id },
	}) as EndpointRef;

const edgeEndpoint = (
	side: "top" | "right" | "bottom" | "left",
	t: number,
): EndpointRef =>
	({
		owner: { id: "obj-1" },
		anchor: { kind: "edge", side, t },
	}) as EndpointRef;

const frameAt = (cx: number, cy: number): TransformedFrame => ({
	cx,
	cy,
	width: 100,
	height: 50,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
});

describe("resolveEndpoint", () => {
	describe("FreeAnchor", () => {
		it("returns the specified point as-is", () => {
			expect(resolveEndpoint(freeEndpoint(10, 20), null, "rect")).toEqual({
				x: 10,
				y: 20,
			});
		});

		it("returns the point even when the frame is null", () => {
			expect(resolveEndpoint(freeEndpoint(5, 15), null, "rect")).toEqual({
				x: 5,
				y: 15,
			});
		});
	});

	describe("CenterAnchor", () => {
		it("returns null when the frame is null", () => {
			expect(resolveEndpoint(centerEndpoint(), null, "rect")).toBeNull();
		});

		it("returns null when the frame is undefined", () => {
			expect(resolveEndpoint(centerEndpoint(), undefined, "rect")).toBeNull();
		});

		it("returns { x: cx, y: cy } of the frame", () => {
			const frame = frameAt(100, 200);
			expect(resolveEndpoint(centerEndpoint(), frame, "rect")).toEqual({
				x: 100,
				y: 200,
			});
		});
	});

	describe("ConnectPointAnchor", () => {
		it("returns null when the frame is null", () => {
			expect(
				resolveEndpoint(connectPointEndpoint("topCenter"), null, "rect"),
			).toBeNull();
		});

		it("topCenter maps to (cx, cy - height/2) when rotation=0", () => {
			const frame = frameAt(100, 100);
			const result = resolveEndpoint(
				connectPointEndpoint("topCenter"),
				frame,
				"rect",
			);
			expect(result).not.toBeNull();
			expect(result!.x).toBeCloseTo(100);
			expect(result!.y).toBeCloseTo(75);
		});

		it("bottomCenter maps to (cx, cy + height/2) when rotation=0", () => {
			const frame = frameAt(100, 100);
			const result = resolveEndpoint(
				connectPointEndpoint("bottomCenter"),
				frame,
				"rect",
			);
			expect(result!.x).toBeCloseTo(100);
			expect(result!.y).toBeCloseTo(125);
		});

		it("leftCenter maps to (cx - width/2, cy) when rotation=0", () => {
			const frame = frameAt(100, 100);
			const result = resolveEndpoint(
				connectPointEndpoint("leftCenter"),
				frame,
				"rect",
			);
			expect(result!.x).toBeCloseTo(50);
			expect(result!.y).toBeCloseTo(100);
		});

		it("rightCenter maps to (cx + width/2, cy) when rotation=0", () => {
			const frame = frameAt(100, 100);
			const result = resolveEndpoint(
				connectPointEndpoint("rightCenter"),
				frame,
				"rect",
			);
			expect(result!.x).toBeCloseTo(150);
			expect(result!.y).toBeCloseTo(100);
		});

		it("lands on an ellipse's arc when the anchor region moves the ray off the center", () => {
			// rx 50 / ry 25: the band centers the ray at local x = 30, where the arc
			// sits at y = -20 and the box's top edge at -25.
			const point = resolveEndpoint(
				connectPointEndpoint("topCenter"),
				frameAt(0, 0),
				"ellipse",
				null,
				{ x: 10, y: -25, width: 40, height: 50 },
			);
			expect(point?.x).toBeCloseTo(30);
			expect(point?.y).toBeCloseTo(-20);
		});

		it("falls back to the center for an id nothing declares", () => {
			const frame = frameAt(100, 100);
			expect(
				resolveEndpoint(connectPointEndpoint("invalidPoint"), frame, "rect"),
			).toEqual({ x: 100, y: 100 });
		});
	});

	describe("ConnectPointAnchor on a declared extra point", () => {
		// The shape is 100x50 centered on (100, 100), so its local left edge is at
		// x = -50 and the declared point sits a quarter of the height above center.
		const leftTip: ExtraConnectPoint = {
			id: "tip",
			point: { x: -50, y: -12.5 },
			direction: { x: -1, y: 0 },
		};

		it("resolves the declared point through the frame transform", () => {
			expect(
				resolveEndpoint(
					connectPointEndpoint("tip"),
					frameAt(100, 100),
					"rect",
					null,
					null,
					[leftTip],
				),
			).toEqual({ x: 50, y: 87.5 });
		});

		it("carries the shape's rotation and flip", () => {
			const flipped = {
				...frameAt(100, 100),
				scaleX: -1,
			} as const;
			expect(
				resolveEndpoint(
					connectPointEndpoint("tip"),
					flipped,
					"rect",
					null,
					null,
					[leftTip],
				),
			).toEqual({ x: 150, y: 87.5 });
		});

		it("falls back to the center when the id is not among the declared ones", () => {
			expect(
				resolveEndpoint(
					connectPointEndpoint("stem"),
					frameAt(100, 100),
					"rect",
					null,
					null,
					[leftTip],
				),
			).toEqual({ x: 100, y: 100 });
		});
	});
});

describe("EdgeAnchor", () => {
	it("resolves the ratio along the named local side", () => {
		// 100 x 50 rect centered on (200, 100): top edge y = 75, x spans 150..250.
		expect(
			resolveEndpoint(edgeEndpoint("top", 0.25), frameAt(200, 100), "rect"),
		).toEqual({ x: 175, y: 75 });
		expect(
			resolveEndpoint(edgeEndpoint("right", 0.75), frameAt(200, 100), "rect"),
		).toEqual({ x: 250, y: 112.5 });
	});

	it("resolves 0.5 to the same point as the matching edge midpoint", () => {
		const frame = frameAt(200, 100);
		expect(resolveEndpoint(edgeEndpoint("bottom", 0.5), frame, "rect")).toEqual(
			resolveEndpoint(connectPointEndpoint("bottomCenter"), frame, "rect"),
		);
	});

	it("lands on an ellipse's arc, not on its box", () => {
		// rx 50 / ry 25: t 0.8 starts the ray at local x = 30, where the arc sits
		// at y = -20 and the box's top edge at -25.
		const point = resolveEndpoint(
			edgeEndpoint("top", 0.8),
			frameAt(0, 0),
			"ellipse",
		);
		expect(point?.x).toBeCloseTo(30);
		expect(point?.y).toBeCloseTo(-20);
	});

	it("returns null when the owner is missing", () => {
		expect(resolveEndpoint(edgeEndpoint("top", 0.25), null, "rect")).toBeNull();
	});
});
