import type { Point, Rect, TransformedFrame } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ExtraConnectPoint } from "../../../model/objects/connector/ExtraConnectPoint";
import {
	calcConnectPoint,
	calcConnectPointDirection,
	calcEdgeAnchorDirection,
	calcEdgeAnchorPoint,
	calcExtraConnectPoint,
	calcExtraConnectPointDirection,
} from "../calcConnectPoint";

const baseFrame: TransformedFrame = {
	cx: 0,
	cy: 0,
	width: 100,
	height: 100,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
};

// Home-plate pentagon (tip 0.3): the vertical edges only span y = -50 … 20.
const homePlate: Point[] = [
	{ x: -50, y: -50 },
	{ x: 50, y: -50 },
	{ x: 50, y: 20 },
	{ x: 0, y: 50 },
	{ x: -50, y: 20 },
];

// The rectangular band above the tip, as the type's anchorRegion would report it.
const bodyBand: Rect = { x: -50, y: -50, width: 100, height: 70 };

// The box of an ellipse of rx 50 / ry 30, passed with geometry "ellipse" and no
// outline polygon.
const ellipseFrame: TransformedFrame = { ...baseFrame, height: 60 };

// The ellipse's own bounding box as a polygon, to stand in for a registered outline.
const ellipseBox: Point[] = [
	{ x: -50, y: -30 },
	{ x: 50, y: -30 },
	{ x: 50, y: 30 },
	{ x: -50, y: 30 },
];

describe("calcConnectPoint", () => {
	describe("with an outline", () => {
		it("centers the side anchors on the anchor region, not the bounding box", () => {
			expect(
				calcConnectPoint(baseFrame, "leftCenter", "rect", homePlate, bodyBand),
			).toEqual({ x: -50, y: -15 });
			expect(
				calcConnectPoint(baseFrame, "rightCenter", "rect", homePlate, bodyBand),
			).toEqual({ x: 50, y: -15 });
		});

		it("keeps the top / bottom anchors on the silhouette's extremes", () => {
			expect(
				calcConnectPoint(baseFrame, "topCenter", "rect", homePlate, bodyBand),
			).toEqual({ x: 0, y: -50 });
			// straight down from the region center lands on the tip
			expect(
				calcConnectPoint(
					baseFrame,
					"bottomCenter",
					"rect",
					homePlate,
					bodyBand,
				),
			).toEqual({ x: 0, y: 50 });
		});

		it("falls back to the bounding-box center band without an anchor region", () => {
			expect(
				calcConnectPoint(baseFrame, "leftCenter", "rect", homePlate),
			).toEqual({
				x: -50,
				y: 0,
			});
		});

		it("follows rotation and flip", () => {
			const rotated = calcConnectPoint(
				{ ...baseFrame, rotation: 90 },
				"leftCenter",
				"rect",
				homePlate,
				bodyBand,
			);
			expect(rotated.x).toBeCloseTo(15);
			expect(rotated.y).toBeCloseTo(-50);

			expect(
				calcConnectPoint(
					{ ...baseFrame, scaleX: -1 },
					"leftCenter",
					"rect",
					homePlate,
					bodyBand,
				),
			).toEqual({ x: 50, y: -15 });
		});
	});

	describe("without an outline", () => {
		it("resolves the bounding-box edge midpoint, matching calcFrameKeyPoint", () => {
			const frame = { ...baseFrame, cx: 200, cy: 300, width: 100, height: 60 };

			expect(calcConnectPoint(frame, "leftCenter", "rect")).toEqual({
				x: 150,
				y: 300,
			});
			expect(calcConnectPoint(frame, "bottomCenter", "rect")).toEqual({
				x: 200,
				y: 330,
			});
		});

		it("still applies the anchor region on the axis the ray does not travel", () => {
			expect(
				calcConnectPoint(baseFrame, "leftCenter", "rect", null, bodyBand),
			).toEqual({ x: -50, y: -15 });
			// travelling vertically, so the region only shifts x (unchanged here)
			expect(
				calcConnectPoint(baseFrame, "topCenter", "rect", null, bodyBand),
			).toEqual({
				x: 0,
				y: -50,
			});
		});
	});

	describe("on an ellipse", () => {
		it("resolves the edge midpoints to the arc's extremes, the same points the box gives", () => {
			const topCenter = calcConnectPoint(ellipseFrame, "topCenter", "ellipse");
			expect(topCenter.x).toBeCloseTo(0);
			expect(topCenter.y).toBeCloseTo(-30);
			const rightCenter = calcConnectPoint(
				ellipseFrame,
				"rightCenter",
				"ellipse",
			);
			expect(rightCenter.x).toBeCloseTo(50);
			expect(rightCenter.y).toBeCloseTo(0);
		});

		it("lands on the arc when an anchor region moves the ray off the center", () => {
			// The ray starts at local x = 30, where the arc sits at y = -24 and the
			// box's top edge at -30.
			const point = calcConnectPoint(
				ellipseFrame,
				"topCenter",
				"ellipse",
				null,
				{
					x: 10,
					y: -30,
					width: 40,
					height: 60,
				},
			);
			expect(point.x).toBeCloseTo(30);
			expect(point.y).toBeCloseTo(-24);
		});
	});

	it("ignores a non-finite anchor region rather than returning NaN", () => {
		// A plugin calculator dividing by a degenerate shape size can hand back NaN.
		const broken = { x: NaN, y: NaN, width: NaN, height: NaN };
		expect(
			calcConnectPoint(baseFrame, "leftCenter", "rect", homePlate, broken),
		).toEqual({ x: -50, y: 0 });
	});
});

describe("calcConnectPointDirection", () => {
	it("returns the anchor's own outward normal", () => {
		expect(calcConnectPointDirection(baseFrame, "leftCenter")).toBe("left");
		expect(calcConnectPointDirection(baseFrame, "rightCenter")).toBe("right");
		expect(calcConnectPointDirection(baseFrame, "topCenter")).toBe("up");
		expect(calcConnectPointDirection(baseFrame, "bottomCenter")).toBe("down");
	});

	it("rotates with the shape", () => {
		const rotated = { ...baseFrame, rotation: 90 };
		expect(calcConnectPointDirection(rotated, "rightCenter")).toBe("down");
		expect(calcConnectPointDirection(rotated, "topCenter")).toBe("right");
	});

	it("mirrors with a flipped shape", () => {
		expect(
			calcConnectPointDirection({ ...baseFrame, scaleX: -1 }, "rightCenter"),
		).toBe("left");
		expect(
			calcConnectPointDirection({ ...baseFrame, scaleY: -1 }, "topCenter"),
		).toBe("down");
	});

	it("stays on the correct axis for a tall shape whose anchor region shifts the anchor", () => {
		// A "center → anchor" vector would tip onto the vertical axis here.
		const tall = { ...baseFrame, width: 40, height: 400 };
		expect(calcConnectPointDirection(tall, "leftCenter")).toBe("left");
	});
});

// A declared anchor on the left edge, half way up: the brace's tip in miniature.
const leftTip: ExtraConnectPoint = {
	id: "tip",
	point: { x: -50, y: -25 },
	direction: { x: -1, y: 0 },
};

describe("calcExtraConnectPoint", () => {
	it("returns the declared point translated onto the shape", () => {
		expect(
			calcExtraConnectPoint({ ...baseFrame, cx: 200, cy: 300 }, leftTip),
		).toEqual({ x: 150, y: 275 });
	});

	it("follows rotation", () => {
		const rotated = calcExtraConnectPoint(
			{ ...baseFrame, rotation: 90 },
			leftTip,
		);
		expect(rotated.x).toBeCloseTo(25);
		expect(rotated.y).toBeCloseTo(-50);
	});

	it("follows a flip", () => {
		expect(
			calcExtraConnectPoint({ ...baseFrame, scaleX: -1 }, leftTip),
		).toEqual({ x: 50, y: -25 });
		expect(
			calcExtraConnectPoint({ ...baseFrame, scaleY: -1 }, leftTip),
		).toEqual({ x: -50, y: 25 });
	});

	it("ignores the outline: the declared point is taken as given", () => {
		// The home plate's silhouette is nowhere near (-50, -25) on that ray, and
		// there is no outline parameter to consult anyway.
		expect(calcExtraConnectPoint(baseFrame, leftTip)).toEqual({
			x: -50,
			y: -25,
		});
	});
});

describe("calcExtraConnectPointDirection", () => {
	it("returns the declared outward direction", () => {
		expect(calcExtraConnectPointDirection(baseFrame, leftTip)).toBe("left");
	});

	it("follows rotation and flip", () => {
		expect(
			calcExtraConnectPointDirection({ ...baseFrame, rotation: 90 }, leftTip),
		).toBe("up");
		expect(
			calcExtraConnectPointDirection({ ...baseFrame, scaleX: -1 }, leftTip),
		).toBe("right");
	});

	it("snaps a diagonal declaration onto one axis", () => {
		const diagonal: ExtraConnectPoint = {
			...leftTip,
			direction: { x: -1, y: -0.2 },
		};
		expect(calcExtraConnectPointDirection(baseFrame, diagonal)).toBe("left");
	});
});

describe("calcEdgeAnchorPoint", () => {
	it("reproduces the matching edge midpoint at t 0.5", () => {
		for (const [side, connectPointId] of [
			["top", "topCenter"],
			["right", "rightCenter"],
			["bottom", "bottomCenter"],
			["left", "leftCenter"],
		] as const) {
			expect(
				calcEdgeAnchorPoint(baseFrame, { kind: "edge", side, t: 0.5 }, "rect"),
			).toEqual(calcConnectPoint(baseFrame, connectPointId, "rect"));
		}
	});

	it("measures t left → right on the horizontal sides", () => {
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "top", t: 0.25 },
				"rect",
			),
		).toEqual({ x: -25, y: -50 });
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "bottom", t: 0.75 },
				"rect",
			),
		).toEqual({ x: 25, y: 50 });
	});

	it("measures t top → bottom on the vertical sides", () => {
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "left", t: 0.25 },
				"rect",
			),
		).toEqual({ x: -50, y: -25 });
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "right", t: 0.75 },
				"rect",
			),
		).toEqual({ x: 50, y: 25 });
	});

	it("clamps a ratio outside 0..1 and reads a non-finite one as the midpoint", () => {
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "top", t: 2 },
				"rect",
			),
		).toEqual({ x: 50, y: -50 });
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "top", t: -1 },
				"rect",
			),
		).toEqual({ x: -50, y: -50 });
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "top", t: NaN },
				"rect",
			),
		).toEqual({ x: 0, y: -50 });
	});

	it("carries the shape's rotation, so the local side turns with it", () => {
		const rotated: TransformedFrame = { ...baseFrame, rotation: 90 };
		// Local (-25, -50) rotates to (50, -25).
		const point = calcEdgeAnchorPoint(
			rotated,
			{
				kind: "edge",
				side: "top",
				t: 0.25,
			},
			"rect",
		);
		expect(point.x).toBeCloseTo(50);
		expect(point.y).toBeCloseTo(-25);
	});

	it("mirrors the ratio under a flip rather than renumbering it", () => {
		const flipped: TransformedFrame = { ...baseFrame, scaleX: -1 };
		expect(
			calcEdgeAnchorPoint(
				flipped,
				{ kind: "edge", side: "top", t: 0.25 },
				"rect",
			),
		).toEqual({ x: 25, y: -50 });
	});

	it("lands on the outline, spreading the ratio over the anchor region", () => {
		// t 0.25 over the body band starts the ray at local x = -25, where the
		// pentagon's left slope has not begun: the hit is still the flat top.
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "bottom", t: 0.25 },
				"rect",
				homePlate,
				bodyBand,
			),
		).toEqual({ x: -25, y: 35 });
	});

	it("falls back to the bounding box when the ray misses the outline", () => {
		expect(
			calcEdgeAnchorPoint(
				baseFrame,
				{ kind: "edge", side: "top", t: 0.25 },
				"rect",
				[{ x: 0, y: 0 }],
			),
		).toEqual({ x: -25, y: -50 });
	});

	describe("on an ellipse", () => {
		it("lands on the arc, not on the bounding box", () => {
			// t 0.8 starts the ray at local x = 30, where the arc sits at y = -24.
			const point = calcEdgeAnchorPoint(
				ellipseFrame,
				{
					kind: "edge",
					side: "top",
					t: 0.8,
				},
				"ellipse",
			);
			expect(point.x).toBeCloseTo(30);
			expect(point.y).toBeCloseTo(-24);
		});

		it("reproduces the matching edge midpoint at t 0.5", () => {
			const point = calcEdgeAnchorPoint(
				ellipseFrame,
				{
					kind: "edge",
					side: "left",
					t: 0.5,
				},
				"ellipse",
			);
			expect(point.x).toBeCloseTo(-50);
			expect(point.y).toBeCloseTo(0);
		});

		it("carries the shape's rotation and flip", () => {
			// Local (30, -24) flips to (-30, -24) and rotates 90° to (24, -30).
			const point = calcEdgeAnchorPoint(
				{ ...ellipseFrame, rotation: 90, scaleX: -1 },
				{ kind: "edge", side: "top", t: 0.8 },
				"ellipse",
			);
			expect(point.x).toBeCloseTo(24);
			expect(point.y).toBeCloseTo(-30);
		});

		it("lets a registered outline polygon take precedence over the geometry", () => {
			expect(
				calcEdgeAnchorPoint(
					ellipseFrame,
					{ kind: "edge", side: "top", t: 0.8 },
					"ellipse",
					ellipseBox,
				),
			).toEqual({ x: 30, y: -30 });
		});

		it("reads an undefined geometry as a rectangle", () => {
			expect(
				calcEdgeAnchorPoint(
					{ ...baseFrame, height: 60 },
					{ kind: "edge", side: "top", t: 0.8 },
					undefined,
				),
			).toEqual({ x: 30, y: -30 });
		});
	});
});

describe("calcEdgeAnchorDirection", () => {
	it("returns each side's outward normal", () => {
		expect(calcEdgeAnchorDirection(baseFrame, "top")).toBe("up");
		expect(calcEdgeAnchorDirection(baseFrame, "right")).toBe("right");
		expect(calcEdgeAnchorDirection(baseFrame, "bottom")).toBe("down");
		expect(calcEdgeAnchorDirection(baseFrame, "left")).toBe("left");
	});

	it("follows the shape's rotation and flips", () => {
		expect(calcEdgeAnchorDirection({ ...baseFrame, rotation: 90 }, "top")).toBe(
			"right",
		);
		expect(calcEdgeAnchorDirection({ ...baseFrame, scaleY: -1 }, "top")).toBe(
			"down",
		);
	});
});
