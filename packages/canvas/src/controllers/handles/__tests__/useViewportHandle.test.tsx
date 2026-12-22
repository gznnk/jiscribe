// @vitest-environment jsdom

import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import { rectDoc } from "../../reducer/__tests__/support/fixtures";
import {
	docOf,
	frameDoc,
	insideFrame,
	openedOn,
	outerDoc,
} from "../../reducer/__tests__/support/nestedCanvas";
import type { CanvasAction } from "../../reducer/CanvasActions";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import type { CanvasViewportHandle } from "../useViewportHandle";
import { useViewportHandle } from "../useViewportHandle";

// Without this React treats `act` as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registries = createTestRegistries();

const handleOn = (state: CanvasControllerState): CanvasViewportHandle => {
	const handles: CanvasViewportHandle[] = [];
	const dispatch = vi.fn<(action: CanvasAction) => void>();
	const svgRef = createRef<SVGSVGElement>();
	const Probe = () => {
		handles.push(useViewportHandle(dispatch, state, registries, svgRef));
		return null;
	};
	const root = createRoot(document.createElement("div"));
	act(() => {
		root.render(<Probe />);
	});
	return handles[0];
};

const HUGE_RECT = { x: 0, y: 0, width: 1e6, height: 1e6 };

describe("useViewportHandle", () => {
	it("holds the zoom it is asked for in the range outside every canvas object", () => {
		const handle = handleOn(openedOn(outerDoc()));
		const centerOnAt = (zoom: number) =>
			handle.centerOn({ x: 0, y: 0 }, { zoom }).zoom;
		expect(centerOnAt(0.00001)).toBe(0.1);
		expect(centerOnAt(99)).toBe(10);
		expect(centerOnAt(0.123456)).toBe(0.1235);
		expect(handle.fitToRect(HUGE_RECT)?.zoom).toBe(0.1);
	});

	it("goes down to where the outer document is at its minimum inside one", () => {
		const state = insideFrame();
		const lowestZoom = 0.1 * (state.enteredCanvas?.fit.scale ?? NaN);
		const handle = handleOn(state);
		expect(handle.centerOn({ x: 0, y: 0 }, { zoom: 0.00001 }).zoom).toBe(
			lowestZoom,
		);
		expect(handle.fitToRect(HUGE_RECT)?.zoom).toBe(lowestZoom);
	});

	it("fits content too wide for the outside range inside one", () => {
		// 40,000 across needs a zoom of about 0.0276.
		const wideDoc = docOf(rectDoc("a", 0, 0), rectDoc("b", 39990, 0));
		const state = insideFrame(docOf(frameDoc("frame-1", wideDoc)));
		const handle = handleOn({
			...state,
			selection: { objectIds: ["a", "b"], part: null },
		});
		for (const camera of [handle.fitToContent(), handle.fitToSelection()]) {
			expect(camera?.zoom).toBeCloseTo((1200 - 2 * 48) / 40000, 5);
		}
	});
});
