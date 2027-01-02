// @vitest-environment jsdom

import type { TransformedFrame } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { CanvasHandleDimensions } from "../../../../../foundation/theme/CanvasTheme";
import { CanvasThemeContext } from "../../../../../foundation/theme/CanvasThemeContext";
import { darkCanvasTheme } from "../../../../../foundation/theme/themePresets";
import type { ObjectTransformHandles } from "../../ObjectTransformHandlesRegistry";
import { TransformControls } from "../TransformControls";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

const FRAME: TransformedFrame = {
	cx: 100,
	cy: 50,
	width: 200,
	height: 100,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
};

const renderResizeHandles = ({
	frame = FRAME,
	zoom,
	handles,
	handleDimensions,
}: {
	frame?: TransformedFrame;
	zoom?: number;
	handles?: ObjectTransformHandles;
	handleDimensions?: Partial<CanvasHandleDimensions>;
} = {}): SVGElement[] => {
	const container = document.createElement("div");
	root = createRoot(container);
	act(() =>
		root?.render(
			<CanvasThemeContext.Provider
				value={{
					...darkCanvasTheme,
					handleDimensions: {
						...darkCanvasTheme.handleDimensions,
						...handleDimensions,
					},
				}}
			>
				<svg>
					<TransformControls
						frame={frame}
						zoom={zoom}
						handles={handles}
						rotatable
					/>
				</svg>
			</CanvasThemeContext.Provider>,
		),
	);
	return [
		...container.querySelectorAll<SVGElement>('[data-action^="resize:"]'),
	];
};

const numberOf = (element: SVGElement, name: string): number =>
	Number(element.getAttribute(name));

/** The sides every handle is drawn with, each distinct value once. */
const sidesOf = (resizeHandles: readonly SVGElement[]): number[] => [
	...new Set(
		resizeHandles.flatMap((handle) => [
			numberOf(handle, "width"),
			numberOf(handle, "height"),
		]),
	),
];

describe("TransformControls: the resize handles", () => {
	it("draws a square on each corner and edge midpoint, with the cursor of its direction", () => {
		const drawn = renderResizeHandles().map((handle) => ({
			tag: handle.tagName,
			action: handle.getAttribute("data-action"),
			x: numberOf(handle, "x") + numberOf(handle, "width") / 2,
			y: numberOf(handle, "y") + numberOf(handle, "height") / 2,
			cursor: handle.style.cursor,
		}));

		// In paint order: the later one takes the press where two overlap.
		expect(drawn).toEqual(
			[
				{ action: "resize:topLeft", x: 0, y: 0, cursor: "nwse-resize" },
				{ action: "resize:topRight", x: 200, y: 0, cursor: "nesw-resize" },
				{ action: "resize:bottomLeft", x: 0, y: 100, cursor: "nesw-resize" },
				{ action: "resize:bottomRight", x: 200, y: 100, cursor: "nwse-resize" },
				{ action: "resize:topCenter", x: 100, y: 0, cursor: "ns-resize" },
				{ action: "resize:bottomCenter", x: 100, y: 100, cursor: "ns-resize" },
				{ action: "resize:rightCenter", x: 200, y: 50, cursor: "ew-resize" },
				{ action: "resize:leftCenter", x: 0, y: 50, cursor: "ew-resize" },
			].map((expected) => ({ tag: "rect", ...expected })),
		);
	});

	it("turns each square about its own center with the frame", () => {
		const resizeHandles = renderResizeHandles({
			frame: { ...FRAME, rotation: 90 },
		});

		expect(resizeHandles).toHaveLength(8);
		resizeHandles.forEach((handle) => {
			const [angle, x, y] = (handle.getAttribute("transform") ?? "")
				.replace(/^rotate\((.*)\)$/, "$1")
				.split(" ")
				.map(Number);
			expect(angle).toBe(90);
			expect(x).toBeCloseTo(
				numberOf(handle, "x") + numberOf(handle, "width") / 2,
				9,
			);
			expect(y).toBeCloseTo(
				numberOf(handle, "y") + numberOf(handle, "height") / 2,
				9,
			);
		});
		// A quarter turn carries the top-left corner (0, 0) to (150, -50).
		expect(numberOf(resizeHandles[0], "x") + 3.5).toBeCloseTo(150, 9);
		expect(numberOf(resizeHandles[0], "y") + 3.5).toBeCloseTo(-50, 9);
	});

	it.each([
		["at zoom 1", {}, 7],
		["at zoom 2, staying 7px on screen", { zoom: 2 }, 3.5],
		["with the theme's radius", { handleDimensions: { anchorRadius: 6 } }, 11],
		[
			"with the theme's stroke taken out of it",
			{ handleDimensions: { anchorStrokeWidth: 2 } },
			6,
		],
		[
			"at zero, which draws nothing, for a stroke as wide as the handle or wider",
			{ handleDimensions: { anchorRadius: 1, anchorStrokeWidth: 3 } },
			0,
		],
	])("sizes the squares %s", (_case, params, expectedSide) => {
		const resizeHandles = renderResizeHandles(params);

		expect(resizeHandles).toHaveLength(8);
		expect(sidesOf(resizeHandles)).toEqual([expectedSide]);
	});

	it("draws only the left and right ones for a type that resizes its width", () => {
		const actions = renderResizeHandles({ handles: { resize: "width" } }).map(
			(handle) => handle.getAttribute("data-action"),
		);

		expect(actions).toEqual(["resize:rightCenter", "resize:leftCenter"]);
	});

	it("draws none for a type that is not resized", () => {
		expect(renderResizeHandles({ handles: { resize: false } })).toEqual([]);
	});
});
