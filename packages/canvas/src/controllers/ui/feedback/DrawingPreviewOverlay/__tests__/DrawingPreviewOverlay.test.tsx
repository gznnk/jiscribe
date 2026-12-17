// @vitest-environment jsdom

import type { Point } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { PathPreview } from "../../../../CanvasTypes";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { defaultCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import type { Stencil } from "../../../objects/Stencil";
import { DrawingPreviewOverlay } from "../DrawingPreviewOverlay";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const polylinePreset = {
	id: "polyline",
	objectType: "polyline",
} as Stencil;
const polygonPreset = { id: "polygon", objectType: "polygon" } as Stencil;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

/** A rubber band ending at `point`, with no guide shown. */
const previewAt = (point: Point, isClosing = false): PathPreview => ({
	point,
	snapFeedback: null,
	axisLockFeedback: null,
	isClosing,
});

/** Renders the overlay for a path and returns what it drew. */
const renderPath = (
	preset: Stencil,
	points: Point[],
	pathPreview: PathPreview | null,
	zoom = 1,
	registries: CanvasRegistries = defaultCanvasRegistries,
) => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() =>
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<svg>
					<DrawingPreviewOverlay
						preset={preset}
						rect={null}
						path={{ points, snapCandidates: { x: [], y: [] } }}
						pathPreview={pathPreview}
						zoom={zoom}
					/>
				</svg>
			</CanvasRegistriesContext.Provider>,
		),
	);
	const wrapper = container.querySelector('[data-testid="drawing-preview"]');
	const marker = wrapper?.querySelector(
		'[data-testid="drawing-preview:start"]',
	);
	return {
		wrapper,
		marker,
		line: wrapper?.querySelector('[data-testid="drawing-preview:line"]'),
		ghost: wrapper?.querySelector('[data-kind="object"]') ?? null,
		/** Tag names of the drawn shape elements, the overlay's own line and markers left out */
		shapeTags: [...(wrapper?.querySelectorAll("polyline, polygon") ?? [])]
			.filter((el) => el.getAttribute("data-testid") === null)
			.map((el) => el.tagName),
		circleCount: wrapper?.querySelectorAll("circle").length,
	};
};

describe("DrawingPreviewOverlay while a path is open", () => {
	it("draws only the first vertex's marker for a single point", () => {
		const drawn = renderPath(polylinePreset, [{ x: 10, y: 20 }], null);
		expect(drawn.wrapper).not.toBeNull();
		expect(drawn.marker?.getAttribute("cx")).toBe("10");
		expect(drawn.marker?.getAttribute("cy")).toBe("20");
		expect(drawn.ghost).toBeNull();
		expect(drawn.line).toBeNull();
	});

	it("draws a polygon's first edge as a line while it has two points", () => {
		const drawn = renderPath(
			polygonPreset,
			[{ x: 10, y: 20 }],
			previewAt({ x: 110, y: 20 }),
		);
		expect(drawn.line?.getAttribute("points")).toBe("10,20 110,20");
		expect(drawn.ghost).toBeNull();
		expect(drawn.marker).not.toBeNull();
	});

	it("draws that line in the stroke and width the ghost takes over with", () => {
		const drawn = renderPath(
			{ ...polygonPreset, defaultOverrides: { stroke: "red" } },
			[{ x: 10, y: 20 }],
			previewAt({ x: 110, y: 20 }),
			4,
		);
		const line = drawn.line as SVGElement;
		expect(line.style.stroke).toBe("red");
		// World units like the ghost's outline, so not divided by the zoom.
		expect(line.getAttribute("stroke-width")).toBe("1.5");
	});

	it("takes that stroke from the type's own default when the preset sets none", () => {
		// A type whose docs are stroked blue unless told otherwise.
		const objectFactory: CanvasRegistries["objectFactory"] = Object.create(
			defaultCanvasRegistries.objectFactory,
		);
		objectFactory.createDoc = (type, position, overrides) => ({
			...defaultCanvasRegistries.objectFactory.createDoc(
				type,
				position,
				overrides,
			),
			stroke: "blue",
		});
		const drawn = renderPath(
			polygonPreset,
			[{ x: 10, y: 20 }],
			previewAt({ x: 110, y: 20 }),
			1,
			{ ...defaultCanvasRegistries, objectFactory },
		);
		expect((drawn.line as SVGElement).style.stroke).toBe("blue");
	});

	it("draws the shape's ghost through the rubber band once the points make one", () => {
		const polyline = renderPath(
			polylinePreset,
			[{ x: 10, y: 20 }],
			previewAt({ x: 110, y: 20 }),
		);
		expect(polyline.ghost).not.toBeNull();
		expect(polyline.shapeTags).toContain("polyline");
		expect(polyline.line).toBeNull();
		act(() => root?.unmount());

		const polygon = renderPath(
			polygonPreset,
			[
				{ x: 10, y: 20 },
				{ x: 110, y: 20 },
			],
			previewAt({ x: 60, y: 90 }),
		);
		expect(polygon.ghost).not.toBeNull();
		expect(polygon.shapeTags).toContain("polygon");
		expect(polygon.line).toBeNull();
		expect(polygon.marker).not.toBeNull();
	});

	it("draws the vertices placed when no rubber band is shown", () => {
		const drawn = renderPath(
			polylinePreset,
			[
				{ x: 10, y: 20 },
				{ x: 110, y: 20 },
			],
			null,
		);
		expect(drawn.ghost).not.toBeNull();
		expect(drawn.marker).not.toBeNull();
	});

	it("rings and fills the marker while a press would close the path", () => {
		const points = [
			{ x: 10, y: 20 },
			{ x: 110, y: 20 },
			{ x: 60, y: 90 },
		];
		const open = renderPath(polygonPreset, points, previewAt({ x: 80, y: 80 }));
		expect(open.marker?.getAttribute("data-closing")).toBe("false");
		expect(open.circleCount).toBe(1);
		const openFill = (open.marker as SVGElement | null)?.style.fill;
		act(() => root?.unmount());

		const closing = renderPath(
			polygonPreset,
			points,
			previewAt({ x: 10, y: 20 }, true),
		);
		expect(closing.marker?.getAttribute("data-closing")).toBe("true");
		expect(closing.circleCount).toBe(2);
		expect((closing.marker as SVGElement | null)?.style.fill).not.toBe(
			openFill,
		);
	});

	it("keeps the marker the same size on screen at any zoom", () => {
		const atOne = renderPath(polylinePreset, [{ x: 10, y: 20 }], null, 1);
		const radiusAtOne = Number(atOne.marker?.getAttribute("r"));
		act(() => root?.unmount());
		const atTwo = renderPath(polylinePreset, [{ x: 10, y: 20 }], null, 2);
		expect(Number(atTwo.marker?.getAttribute("r"))).toBe(radiusAtOne / 2);
	});
});
