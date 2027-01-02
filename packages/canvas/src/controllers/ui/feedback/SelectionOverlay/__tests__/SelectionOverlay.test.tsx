// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { ObjectPartOutline } from "../../ObjectPartOutline";
import { Outline } from "../../Outline";
import { SelectionOverlay } from "../SelectionOverlay";

vi.mock("../../Outline", () => ({ Outline: vi.fn(() => null) }));
vi.mock("../../ObjectPartOutline", () => ({
	ObjectPartOutline: vi.fn(() => null),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** A frame of a type declaring no turnAndFlip and holding no turn fields, which the reader copies. */
const unturned = {
	id: "box-1",
	type: "box",
	features: { type: "box", geometry: "rect", transform: {} },
	cx: 50,
	cy: 25,
	width: 100,
	height: 50,
} as unknown as ObjectState;

const registries = createTestRegistries();
registries.objectPartKind.register("box", [
	{
		kind: "cell",
		has: () => true,
		list: () => ["a", "b"],
		region: () => ({ x: -10, y: -10, width: 20, height: 20 }),
	},
]);

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

/** Renders the overlay into one mount; a new `objects` record each call re-renders it. */
const render = (selection: CanvasSelection, zoom = 1) => {
	if (container === null || root === null) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<svg>
					<SelectionOverlay
						selection={selection}
						objects={{ "box-1": unturned }}
						isTextEditing={false}
						zoom={zoom}
					/>
				</svg>
			</CanvasRegistriesContext.Provider>,
		);
	});
};

beforeEach(() => {
	vi.mocked(Outline).mockClear();
	vi.mocked(ObjectPartOutline).mockClear();
});

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("SelectionOverlay", () => {
	it("hands an object's Outline the same frame on a re-render, for a type the reader copies", () => {
		render(selectionOf(["box-1"]));
		render(selectionOf(["box-1"]));

		const frames = vi.mocked(Outline).mock.calls.map(([props]) => props.frame);
		expect(frames.length).toBeGreaterThanOrEqual(1);
		expect(frames[0]).not.toBe(unturned);
		for (const frame of frames) {
			expect(frame).toBe(frames[0]);
		}
	});

	it("states the outlines' stroke width on its group, the same on screen at any zoom", () => {
		const groupStrokeWidth = () =>
			container
				?.querySelector('[data-layer="selection-overlay"]')
				?.getAttribute("stroke-width");

		render(selectionOf(["box-1"]), 1);
		expect(groupStrokeWidth()).toBe("1.5");
		render(selectionOf(["box-1"]), 2);
		expect(groupStrokeWidth()).toBe("0.75");
		render(selectionOf(["box-1"]), 0.5);
		expect(groupStrokeWidth()).toBe("3");
	});

	it("re-renders no outline on a zoom step", () => {
		render(selectionOf(["box-1"]), 1);
		const rendersBeforeZoom = vi.mocked(Outline).mock.calls.length;
		render(selectionOf(["box-1"]), 2);
		expect(vi.mocked(Outline).mock.calls).toHaveLength(rendersBeforeZoom);
	});

	it("draws no group while nothing is selected", () => {
		render(selectionOf([]));
		expect(
			container?.querySelector('[data-layer="selection-overlay"]'),
		).toBeNull();
	});

	it("places every picked part by the one frame of its owner, kept across re-renders", () => {
		const picked = selectionOf(["box-1"], {
			kind: "cell",
			ranges: [{ anchorId: "a", focusId: "b" }],
		});

		render(picked);
		render(picked);

		const transforms = vi
			.mocked(ObjectPartOutline)
			.mock.calls.map(([props]) => props.transform);
		expect(transforms).toHaveLength(4);
		expect(transforms[0]).not.toBe(unturned);
		for (const transform of transforms) {
			expect(transform).toBe(transforms[0]);
		}
	});
});
