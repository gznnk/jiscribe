// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { SnapGuides } from "../SnapGuides";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Renders one x-snap guide (line from y=20 to y=60) and returns its dash attributes. */
const renderGuideDash = (zoom: number) => {
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() =>
		root.render(
			<svg>
				<SnapGuides
					snapFeedback={{
						x: [
							{
								coordinate: 100,
								lineStart: 20,
								lineEnd: 60,
								sourceObjectIds: ["a"],
							},
						],
						y: [],
					}}
					zoom={zoom}
				/>
			</svg>,
		),
	);
	const line = container.querySelector('[data-testid="snap-guide:x"]');
	const dash = {
		strokeWidth: line?.getAttribute("stroke-width"),
		strokeDasharray: line?.getAttribute("stroke-dasharray"),
		strokeDashoffset: line?.getAttribute("stroke-dashoffset"),
	};
	act(() => root.unmount());
	return dash;
};

describe("SnapGuides", () => {
	it("keeps the stroke and dashes the same on screen at any zoom", () => {
		// zoom 1: the line starts 16 above lineStart, at 4; 4 mod 7 = 4
		expect(renderGuideDash(1)).toEqual({
			strokeWidth: "1",
			strokeDasharray: "4, 3",
			strokeDashoffset: "4",
		});
		// zoom 2: the line starts 8 above lineStart, at 12; 12 mod 3.5 = 1.5
		expect(renderGuideDash(2)).toEqual({
			strokeWidth: "0.5",
			strokeDasharray: "2, 1.5",
			strokeDashoffset: "1.5",
		});
	});
});
