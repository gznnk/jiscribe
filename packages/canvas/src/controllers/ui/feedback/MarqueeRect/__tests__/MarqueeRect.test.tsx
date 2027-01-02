// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { MarqueeRect } from "../MarqueeRect";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Renders a marquee at the given zoom and returns the rect's stroke attributes. */
const renderStroke = (zoom: number) => {
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() =>
		root.render(
			<svg>
				<MarqueeRect
					rect={{ startX: 10, startY: 20, endX: 110, endY: 70 }}
					zoom={zoom}
				/>
			</svg>,
		),
	);
	const rect = container.querySelector('[data-testid="marquee-rect"]');
	const stroke = {
		strokeWidth: rect?.getAttribute("stroke-width"),
		strokeDasharray: rect?.getAttribute("stroke-dasharray"),
		rx: rect?.getAttribute("rx"),
	};
	act(() => root.unmount());
	return stroke;
};

describe("MarqueeRect", () => {
	it("keeps the stroke, dashes and corner radius the same on screen at any zoom", () => {
		expect(renderStroke(1)).toEqual({
			strokeWidth: "1.5",
			strokeDasharray: "5, 3",
			rx: "2",
		});
		expect(renderStroke(2)).toEqual({
			strokeWidth: "0.75",
			strokeDasharray: "2.5, 1.5",
			rx: "1",
		});
	});
});
