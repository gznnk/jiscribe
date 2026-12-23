// @vitest-environment jsdom

import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CanvasView } from "../CanvasView";
import { deriveGridLineColor } from "../layers/background/deriveGridLineColor";
import type { Viewport } from "../Viewport";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const VIEWPORT: Viewport = {
	minX: 10,
	minY: 20,
	width: 400,
	height: 300,
	zoom: 0.5,
};
const OUTER_VIEWPORT: Viewport = {
	minX: -7,
	minY: -9,
	width: 400,
	height: 300,
	zoom: 2,
};
const TRANSFORM = "scale(4) translate(-10 -20)";

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

const render = (
	props: Partial<React.ComponentProps<typeof CanvasView>> = {},
): SVGSVGElement => {
	act(() =>
		root.render(
			<CanvasView
				objects={{}}
				rootIds={[]}
				viewport={VIEWPORT}
				svgRef={createRef()}
				showGrid={true}
				{...props}
			>
				<circle data-overlay="" />
			</CanvasView>,
		),
	);
	const svg = container.querySelector("svg");
	if (svg === null) {
		throw new Error("no svg is drawn");
	}
	return svg;
};

/** The rect the grid pattern is painted on, covering the view the grid is ruled for. */
const gridRectOf = (svg: SVGSVGElement): Element | null =>
	[...svg.querySelectorAll('rect[fill^="url(#"]')].find(
		(rect) => rect.closest("pattern") === null,
	) ?? null;

const boxOf = (element: Element | null): number[] =>
	["x", "y", "width", "height"].map((name) =>
		Number(element?.getAttribute(name)),
	);

/** The child of the SVG holding `element`. */
const layerOf = (svg: SVGSVGElement, element: Element | null) =>
	[...svg.children].findIndex((layer) => layer.contains(element));

describe("CanvasView", () => {
	it("rules the grid in the space of its objects, ungrouped, when no other is given", () => {
		const svg = render();
		const gridRect = gridRectOf(svg);
		expect(boxOf(gridRect)).toEqual([10, 20, 800, 600]);
		expect(gridRect?.closest("g[transform]")).toBeNull();
	});

	it("rules the grid for another space's view, brought into place by its transform", () => {
		const svg = render({
			gridSpace: { viewport: OUTER_VIEWPORT, transform: TRANSFORM },
		});
		const gridRect = gridRectOf(svg);
		expect(boxOf(gridRect)).toEqual([-7, -9, 200, 150]);
		expect(gridRect?.closest("g[transform]")?.getAttribute("transform")).toBe(
			TRANSFORM,
		);
		// The SVG itself still shows its objects' own view.
		expect(svg.getAttribute("viewBox")).toBe("10 20 800 600");
	});

	it("leaves no empty group behind when the grid is off", () => {
		const svg = render({
			showGrid: false,
			gridSpace: { viewport: OUTER_VIEWPORT, transform: TRANSFORM },
		});
		expect(svg.querySelector("g[transform]")).toBeNull();
	});

	it("draws the underlay over the grid and under the content, once there is one", () => {
		const childCountWithout = render().childElementCount;
		const svg = render({ underlay: <g data-underlay="" /> });
		expect(svg.childElementCount).toBe(childCountWithout + 1);

		const underlayLayer = layerOf(svg, svg.querySelector("[data-underlay]"));
		expect(underlayLayer).toBeGreaterThan(layerOf(svg, gridRectOf(svg)));
		expect(underlayLayer).toBeLessThan(
			layerOf(svg, svg.querySelector("[data-overlay]")),
		);
	});

	it("paints the page and derives the grid line from the background it is given", () => {
		const svg = render({ background: "rgb(20, 30, 40)" });
		expect(svg.style.backgroundColor).toBe("rgb(20, 30, 40)");
		const lineColor = deriveGridLineColor("rgb(20, 30, 40)");
		expect(lineColor).not.toBeNull();
		expect(svg.querySelector("pattern")?.outerHTML).toContain(lineColor);
	});
});
