// @vitest-environment jsdom

import { ARROW_SIZE, calcArrowHeadLength } from "@jiscribe/doc";
import { calcPolyEndAimPoints } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { PolylineState } from "../../../../../states/objects/primitives/polyline/PolylineState";
import { Polyline } from "../Polyline";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

/** Renders a polyline from (0,0) to (100,0), its start head pointing along -x. */
const renderPolyline = (fields: Partial<PolylineState>): HTMLElement => {
	const state = {
		id: "line",
		type: "polyline",
		points: [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		strokeWidth: 2,
		...fields,
	} as PolylineState;
	const container = document.createElement("div");
	root = createRoot(container);
	act(() =>
		root?.render(
			<svg>
				<Polyline {...state} />
			</svg>,
		),
	);
	return container;
};

describe("Polyline arrowheads", () => {
	it("scales the head by strokeWidth × arrowScale, outlined at the stroke width, and stops the line at its base", () => {
		const container = renderPolyline({
			startArrow: "HollowDiamond",
			arrowScale: 0.5,
		});

		const head = container.querySelector('polygon[data-kind="object"]');
		// Pointing along -x: the matrix's `a` term is -scale.
		expect(head?.getAttribute("transform")).toMatch(/^matrix\(-1, /);
		expect(head?.getAttribute("stroke-width")).toBe("2");
		const drawnLine = [...container.querySelectorAll("polyline")].find(
			(polyline) => !polyline.hasAttribute("data-kind"),
		);
		expect(drawnLine?.getAttribute("points")).toBe(`${ARROW_SIZE},0 100,0`);
	});

	it("thins the outline below arrowScale 0.5 and keeps it at the stroke width at 1", () => {
		// Thinned, the head is drawn as a group: the wedge and the V inside it.
		const thinHead = renderPolyline({
			endArrow: "OpenArrow",
			arrowScale: 0.3,
		}).querySelector('g[data-kind="object"] polyline');
		expect(thinHead?.getAttribute("stroke-width")).toBe("2");
		act(() => root?.unmount());

		const plainHead = renderPolyline({
			endArrow: "OpenArrow",
			arrowScale: 1,
		}).querySelector('polyline[data-kind="object"]:not([points^="0,0 100"])');
		expect(plainHead?.getAttribute("stroke-width")).toBe("1");
	});

	it("stops the line one stroke width short of an OpenArrow thinned below 0.5", () => {
		const container = renderPolyline({
			endArrow: "OpenArrow",
			arrowScale: 0.3,
		});
		const drawnLine = [...container.querySelectorAll("polyline")].find(
			(polyline) => !polyline.hasAttribute("data-kind"),
		);
		const lineEnd = Number(
			drawnLine?.getAttribute("points")?.split(" ")[1]?.split(",")[0],
		);
		expect(lineEnd).toBeCloseTo(100 - 2, 9);
	});

	it("stops the line short of a thinned OpenArrow at the start, and fills its wedge", () => {
		const container = renderPolyline({
			startArrow: "OpenArrow",
			arrowScale: 0.3,
		});
		const drawnLine = [...container.querySelectorAll("polyline")].find(
			(polyline) => !polyline.hasAttribute("data-kind"),
		);
		const lineStart = Number(
			drawnLine?.getAttribute("points")?.split(" ")[0]?.split(",")[0],
		);
		expect(lineStart).toBeCloseTo(2, 9);
		expect(
			container.querySelector('g[data-kind="object"] polygon'),
		).not.toBeNull();
	});

	it("aims a head past a point lying on its end, and stops the line short of it", () => {
		const container = renderPolyline({
			points: [
				{ x: 0, y: 0 },
				{ x: 0, y: 0 },
				{ x: 0, y: 100 },
			],
			startArrow: "HollowTriangle",
			arrowScale: 0.5,
		});

		const [a, b] = (
			container
				.querySelector('polygon[data-kind="object"]')
				?.getAttribute("transform")
				?.match(/-?[\d.e+-]+/g) ?? []
		).map(Number);
		// Pointing along -y, away from the third point.
		expect(Math.atan2(b, a)).toBeCloseTo(-Math.PI / 2, 9);
		const drawnLine = [...container.querySelectorAll("polyline")].find(
			(polyline) => !polyline.hasAttribute("data-kind"),
		);
		expect(drawnLine?.getAttribute("points")).toBe(`0,${ARROW_SIZE} 0,100`);
	});

	it("draws the end's head at the point kept where the last point lies within 0.5px of it", () => {
		const container = renderPolyline({
			points: [
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
				{ x: 100.3, y: 0 },
			],
			endArrow: "HollowTriangle",
		});

		const matrix = (
			container
				.querySelector('polygon[data-kind="object"]')
				?.getAttribute("transform")
				?.match(/-?[\d.e+-]+/g) ?? []
		).map(Number);
		// The translation terms (e, f) of matrix(a, b, c, d, e, f).
		expect(matrix.slice(4)).toEqual([100, 0]);
	});

	it("draws no head on a polyline whose points all lie within 0.5px", () => {
		for (const points of [
			[
				{ x: 5, y: 5 },
				{ x: 5.3, y: 5 },
			],
			[{ x: 5, y: 5 }],
		]) {
			const container = renderPolyline({
				points,
				startArrow: "FilledTriangle",
				endArrow: "HollowTriangle",
			});
			// The hit area alone.
			expect(container.querySelectorAll('[data-kind="object"]')).toHaveLength(
				1,
			);
			act(() => root?.unmount());
			root = null;
		}
	});

	it("aims a head on a curved end from its base to its tip along the curve, not along the tangent at the tip", () => {
		// The last segment arrives at (100,0) heading straight down (+y), bulging above.
		const points = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleIn: { x: 0, y: -50 } },
		];
		const container = renderPolyline({
			points,
			endArrow: "HollowTriangle",
			arrowScale: 1,
		});

		const [a, b] = (
			container
				.querySelector('polygon[data-kind="object"]')
				?.getAttribute("transform")
				?.match(/-?[\d.e+-]+/g) ?? []
		).map(Number);
		const aimPoint = calcPolyEndAimPoints(
			points,
			0,
			calcArrowHeadLength("HollowTriangle", 2, 1),
		).end;
		const headRadians = Math.atan2(b, a);
		expect(headRadians).toBeCloseTo(
			Math.atan2(0 - aimPoint.y, 100 - aimPoint.x),
			9,
		);
		expect(headRadians).toBeLessThan(Math.PI / 2 - 0.05);
	});

	it("aims a head on a curved start by the start's own head length, apart from the end's", () => {
		// Both end segments curve; the start's mark runs longer than the end's.
		const points = [
			{ x: 0, y: 0, handleOut: { x: 0, y: -50 } },
			{ x: 100, y: 0 },
			{ x: 200, y: 0, handleIn: { x: 0, y: -50 } },
		];
		const container = renderPolyline({
			points,
			startArrow: "CrowFootOneMany",
			endArrow: "FilledTriangle",
			strokeWidth: 4,
			arrowScale: 1,
		});

		const headRadians = (selector: string): number => {
			const [a, b] = (
				container
					.querySelector(selector)
					?.getAttribute("transform")
					?.match(/-?[\d.e+-]+/g) ?? []
			).map(Number);
			return Math.atan2(b, a);
		};
		const startLength = calcArrowHeadLength("CrowFootOneMany", 4, 1);
		const endLength = calcArrowHeadLength("FilledTriangle", 4, 1);
		expect(startLength).not.toBeCloseTo(endLength, 0);
		const aimPoints = calcPolyEndAimPoints(points, startLength, endLength);
		expect(headRadians('path[data-kind="object"][transform]')).toBeCloseTo(
			Math.atan2(0 - aimPoints.start.y, 0 - aimPoints.start.x),
			9,
		);
		expect(headRadians('polygon[data-kind="object"]')).toBeCloseTo(
			Math.atan2(0 - aimPoints.end.y, 200 - aimPoints.end.x),
			9,
		);
	});
});

describe("Polyline curves", () => {
	it("draws a curved polyline and its hit area as paths, the hit area carrying the object's data", () => {
		const container = renderPolyline({
			points: [
				{ x: 0, y: 0, handleOut: { x: 30, y: -40 } },
				{ x: 100, y: 0 },
				{ x: 100, y: 50 },
			],
		});

		expect(container.querySelector("polyline")).toBeNull();
		const paths = [...container.querySelectorAll("path")];
		expect(paths).toHaveLength(2);
		const hitArea = paths.find((path) => path.hasAttribute("data-kind"));
		expect(hitArea?.getAttribute("data-kind")).toBe("object");
		expect(hitArea?.getAttribute("data-id")).toBe("line");
		for (const path of paths) {
			expect(path.getAttribute("d")).toBe(
				"M 0,0 C 30,-40 100,0 100,0 L 100,50",
			);
		}
	});

	it("keeps the polyline elements where every handle is a zero offset or bends nothing", () => {
		const container = renderPolyline({
			points: [
				{ x: 0, y: 0, handleIn: { x: 40, y: 40 } },
				{ x: 100, y: 0, handleIn: { x: 0, y: 0 }, handleOut: { x: 9, y: 9 } },
			],
		});

		expect(container.querySelector("path")).toBeNull();
		expect(
			container
				.querySelector('polyline[data-kind="object"]')
				?.getAttribute("points"),
		).toBe("0,0 100,0");
	});

	it("stops a curved line short of its head, cut along the curve", () => {
		const container = renderPolyline({
			points: [
				{ x: 0, y: 0, handleOut: { x: 0, y: -50 } },
				{ x: 100, y: 0 },
			],
			startArrow: "HollowTriangle",
			arrowScale: 0.5,
		});

		const drawnLine = [...container.querySelectorAll("path")].find(
			(path) => !path.hasAttribute("data-kind"),
		);
		const [startX, startY] = (
			drawnLine
				?.getAttribute("d")
				?.match(/^M (\S+),(\S+) C/)
				?.slice(1) ?? []
		).map(Number);
		// The curve leaves (0,0) heading up (-y), so the cut lies above it, about
		// ARROW_SIZE along the curve.
		expect(startY).toBeLessThan(0);
		expect(Math.hypot(startX, startY)).toBeGreaterThan(ARROW_SIZE * 0.9);
		expect(Math.hypot(startX, startY)).toBeLessThanOrEqual(ARROW_SIZE);
	});
});
