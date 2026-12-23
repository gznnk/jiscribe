// @vitest-environment jsdom

import type { BoundingBox } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { DropFrameOutline } from "../DropFrameOutline";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const BOUNDS: BoundingBox = { left: 600, top: 10, right: 800, bottom: 60 };

/** Renders the outline and returns the attributes of what it draws, null for nothing. */
const renderOutline = (bounds: BoundingBox | null, zoom: number) => {
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() =>
		root.render(
			<svg>
				<DropFrameOutline bounds={bounds} zoom={zoom} />
			</svg>,
		),
	);
	const outline = container.querySelector('[data-testid="drop-frame"]');
	const attributes =
		outline === null
			? null
			: Object.fromEntries(
					["x", "y", "width", "height", "stroke-width", "pointer-events"].map(
						(name) => [name, outline.getAttribute(name)],
					),
				);
	act(() => root.unmount());
	return attributes;
};

describe("DropFrameOutline", () => {
	it("draws the rect, its stroke as wide on screen at any zoom, and takes no pointer", () => {
		const drawn = {
			x: "600",
			y: "10",
			width: "200",
			height: "50",
			"pointer-events": "none",
		};
		expect(renderOutline(BOUNDS, 1)).toEqual({ ...drawn, "stroke-width": "2" });
		expect(renderOutline(BOUNDS, 4)).toEqual({
			...drawn,
			"stroke-width": "0.5",
		});
	});

	it("draws nothing without a rect", () => {
		expect(renderOutline(null, 1)).toBeNull();
	});
});
