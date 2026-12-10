// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { PolygonState } from "../../../../../states/objects/primitives/polygon/PolygonState";
import { Polygon } from "../Polygon";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

const renderPolygon = (points: PolygonState["points"]): HTMLElement => {
	const state = {
		id: "shape",
		type: "polygon",
		points,
		strokeWidth: 2,
		strokeDashType: "dashed",
	} as PolygonState;
	const container = document.createElement("div");
	root = createRoot(container);
	act(() =>
		root?.render(
			<svg>
				<Polygon {...state} />
			</svg>,
		),
	);
	return container;
};

describe("Polygon", () => {
	it("keeps its polygon element where no segment curves", () => {
		const container = renderPolygon([
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleIn: { x: 0, y: 0 } },
			{ x: 50, y: 80 },
		]);

		expect(container.querySelector("path")).toBeNull();
		expect(
			container
				.querySelector('polygon[data-kind="object"]')
				?.getAttribute("points"),
		).toBe("0,0 100,0 50,80");
	});

	it("draws a curved polygon as a closed path with the polygon's data and stroke", () => {
		const plain = renderPolygon([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 50, y: 80 },
		]).querySelector("polygon");
		const plainStrokeWidth = plain?.getAttribute("stroke-width");
		const plainDasharray = plain?.getAttribute("stroke-dasharray");
		act(() => root?.unmount());

		const container = renderPolygon([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 50, y: 80, handleOut: { x: -60, y: 0 } },
		]);

		expect(container.querySelector("polygon")).toBeNull();
		const path = container.querySelector("path");
		expect(path?.getAttribute("data-kind")).toBe("object");
		expect(path?.getAttribute("data-id")).toBe("shape");
		expect(path?.getAttribute("d")).toBe(
			"M 0,0 L 100,0 L 50,80 C -10,80 0,0 0,0 Z",
		);
		expect(plainDasharray).toBeTruthy();
		expect(path?.getAttribute("stroke-width")).toBe(plainStrokeWidth);
		expect(path?.getAttribute("stroke-dasharray")).toBe(plainDasharray);
	});
});
