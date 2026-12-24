// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { AxisLockGuide } from "../AxisLockGuide";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Renders the vertical axis-lock guide and returns its dash attributes. */
const renderGuideDash = (zoom: number) => {
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() =>
		root.render(
			<svg>
				<AxisLockGuide
					axisLockFeedback={{ x: 100 }}
					viewport={{ minX: 0, minY: 0, width: 800, height: 600, zoom }}
				/>
			</svg>,
		),
	);
	const line = container.querySelector('[data-testid="axis-lock-guide:x"]');
	const dash = {
		strokeWidth: line?.getAttribute("stroke-width"),
		strokeDasharray: line?.getAttribute("stroke-dasharray"),
	};
	act(() => root.unmount());
	return dash;
};

describe("AxisLockGuide", () => {
	it("keeps the stroke and dashes the same on screen at any zoom", () => {
		expect(renderGuideDash(1)).toEqual({
			strokeWidth: "1",
			strokeDasharray: "4, 3",
		});
		expect(renderGuideDash(2)).toEqual({
			strokeWidth: "0.5",
			strokeDasharray: "2, 1.5",
		});
	});
});
