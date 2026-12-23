// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import {
	createTestPathDrawMode,
	createTestPathPreview,
} from "../../../../__tests__/support/createTestPathDraw";
import type {
	CanvasControllerState,
	CanvasDrag,
	PathPreview,
} from "../../../../CanvasTypes";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { Stencil } from "../../../objects/Stencil";
import { CanvasControlLayers } from "../CanvasControlLayers";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registries = createTestRegistries();

const emptyDoc = { version: 1, root: [] } as unknown as CanvasDoc;

/** A rubber band snapped onto x = 40 and locked to the horizontal through y = 50. */
const guidedPreview: PathPreview = {
	...createTestPathPreview(),
	snapFeedback: {
		x: [{ coordinate: 40, lineStart: 0, lineEnd: 50, sourceObjectIds: ["a"] }],
		y: [],
	},
	axisLockFeedback: { y: 50 },
};

/** An inert drag carrying guides of its own at x = 70 and y = 80. */
const guidedDrag = {
	kind: "inert",
	snapFeedback: {
		x: [{ coordinate: 70, lineStart: 0, lineEnd: 50, sourceObjectIds: ["b"] }],
		y: [],
	},
	axisLockFeedback: { y: 80 },
} as unknown as CanvasDrag;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

/** Renders the layers and reads back where the guides were drawn. */
const renderGuides = (overrides: Partial<CanvasControllerState>) => {
	const canvasState: CanvasControllerState = {
		...createInitialControllerState(emptyDoc, registries),
		...overrides,
	};
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() =>
		mounted.render(
			<svg>
				<CanvasControlLayers
					canvasState={canvasState}
					draftObjects={canvasState.objects}
				/>
			</svg>,
		),
	);
	const readAll = (testId: string, attribute: string) =>
		[...(container?.querySelectorAll(`[data-testid="${testId}"]`) ?? [])].map(
			(el) => el.getAttribute(attribute),
		);
	return {
		snapX: readAll("snap-guide:x", "x1"),
		axisLockY: readAll("axis-lock-guide:y", "y1"),
		previewCount: readAll("drawing-preview", "data-testid").length,
	};
};

describe("CanvasControlLayers guides while a path is open", () => {
	it("draws the rubber band's guides when no drag has any", () => {
		const drawn = renderGuides({
			mode: createTestPathDrawMode(),
			pathPreview: guidedPreview,
		});
		expect(drawn.snapX).toEqual(["40"]);
		expect(drawn.axisLockY).toEqual(["50"]);
		expect(drawn.previewCount).toBe(1);
	});

	it("draws a drag's guides over the rubber band's", () => {
		const drawn = renderGuides({
			mode: createTestPathDrawMode(),
			pathPreview: guidedPreview,
			drag: guidedDrag,
		});
		expect(drawn.snapX).toEqual(["70"]);
		expect(drawn.axisLockY).toEqual(["80"]);
	});

	it("ignores a rubber band left without a path", () => {
		const drawn = renderGuides({
			mode: {
				kind: "draw",
				preset: { id: "polyline", objectType: "polyline" } as Stencil,
			},
			pathPreview: guidedPreview,
		});
		expect(drawn.snapX).toEqual([]);
		expect(drawn.axisLockY).toEqual([]);
		expect(drawn.previewCount).toBe(0);
	});
});

describe("CanvasControlLayers outline of the canvas object a drag would drop into", () => {
	const dropFrames = [
		{ frameId: "front", bounds: { left: 10, top: 0, right: 60, bottom: 50 } },
		{ frameId: "back", bounds: { left: 80, top: 0, right: 90, bottom: 50 } },
	];

	/** The x of every outline drawn during a move drag that is over `dropFrameId`. */
	const renderOutlineXs = (dropFrameId: string | undefined) => {
		const canvasState: CanvasControllerState = {
			...createInitialControllerState(emptyDoc, registries),
			drag: {
				kind: "move",
				dropFrames,
				dropFrameId,
				snapFeedback: null,
				axisLockFeedback: null,
			} as unknown as CanvasDrag,
		};
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
		const mounted = root;
		act(() =>
			mounted.render(
				<svg>
					<CanvasControlLayers
						canvasState={canvasState}
						draftObjects={canvasState.objects}
					/>
				</svg>,
			),
		);
		return [...container.querySelectorAll('[data-testid="drop-frame"]')].map(
			(outline) => outline.getAttribute("x"),
		);
	};

	it("is drawn around that one alone", () => {
		expect(renderOutlineXs("back")).toEqual(["80"]);
	});

	it("is not drawn while the drag is over none", () => {
		expect(renderOutlineXs(undefined)).toEqual([]);
	});
});

describe("CanvasControlLayers rotation knob", () => {
	/** A rect, which its type lets turn, selected alone. */
	const selectedRect = {
		objects: {
			"rect-1": {
				id: "rect-1",
				type: "rect",
				features: { type: "rect", geometry: "rect", transform: true },
				cx: 50,
				cy: 25,
				width: 100,
				height: 50,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
			} as unknown as ObjectState,
		},
		selection: selectionOf(["rect-1"]),
	};

	const hasKnob = (overrides: Partial<CanvasControllerState>): boolean => {
		const canvasState: CanvasControllerState = {
			...createInitialControllerState(emptyDoc, registries),
			...selectedRect,
			...overrides,
		};
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
		const mounted = root;
		act(() =>
			mounted.render(
				<svg>
					<CanvasControlLayers
						canvasState={canvasState}
						draftObjects={canvasState.objects}
					/>
				</svg>,
			),
		);
		return container.querySelector('[data-action="rotation"]') !== null;
	};

	it("is drawn for a selection its types let turn", () => {
		expect(hasKnob({})).toBe(true);
	});

	/** A frame of a type declaring no turnAndFlip: never turned, never flipped. */
	const unturnableFrame = {
		...selectedRect.objects["rect-1"],
		id: "tile-1",
		type: "tile",
		features: { type: "tile", geometry: "rect", transform: {} },
		cx: 200,
	} as unknown as ObjectState;

	it("is not drawn for a frame type without turnAndFlip selected alone", () => {
		expect(
			hasKnob({
				objects: { ...selectedRect.objects, "tile-1": unturnableFrame },
				selection: selectionOf(["tile-1"]),
			}),
		).toBe(false);
	});

	it("is not drawn for a group holding a frame type without turnAndFlip", () => {
		const group = {
			...selectedRect.objects["rect-1"],
			id: "group-1",
			type: "group",
			features: { type: "group", geometry: "rect", transform: true },
			childIds: ["rect-1", "tile-1"],
		} as unknown as ObjectState;

		expect(
			hasKnob({
				objects: {
					...selectedRect.objects,
					"tile-1": unturnableFrame,
					"group-1": group,
				},
				selection: selectionOf(["group-1"]),
			}),
		).toBe(false);
	});

	it("follows the answer a transform drag read at its start", () => {
		const transformDrag = {
			kind: "transform",
			startSnapshot: { allowedSelectionTransforms: { turnAndFlip: false } },
			snapFeedback: null,
			axisLockFeedback: null,
		} as unknown as CanvasDrag;

		expect(hasKnob({ drag: transformDrag })).toBe(false);
	});
});

describe("CanvasControlLayers selection outline", () => {
	/** A frame of a type whose parts are boxes of their own, so one of them can be picked. */
	const tile = {
		id: "tile-1",
		type: "tile",
		features: { type: "tile", geometry: "rect", transform: {} },
		cx: 50,
		cy: 25,
		width: 100,
		height: 50,
	} as unknown as ObjectState;

	const partRegistries = createTestRegistries();
	partRegistries.objectPartKind.register("tile", [
		{
			kind: "cell",
			has: () => true,
			list: () => ["a"],
			region: () => ({ x: -10, y: -10, width: 20, height: 20 }),
		},
	]);

	/** Renders the layers at 200% and reads the stroke widths the overlay and the rects in it state. */
	const renderOutlineStrokes = (
		selection: CanvasControllerState["selection"],
	) => {
		const initialState = createInitialControllerState(emptyDoc, partRegistries);
		const canvasState: CanvasControllerState = {
			...initialState,
			objects: { "tile-1": tile },
			selection,
			viewport: { ...initialState.viewport, zoom: 2 },
		};
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
		const mounted = root;
		act(() =>
			mounted.render(
				<CanvasRegistriesContext.Provider value={partRegistries}>
					<svg>
						<CanvasControlLayers
							canvasState={canvasState}
							draftObjects={canvasState.objects}
						/>
					</svg>
				</CanvasRegistriesContext.Provider>,
			),
		);
		const overlay = container.querySelector('[data-layer="selection-overlay"]');
		return {
			overlay: overlay?.getAttribute("stroke-width"),
			rects: [...(overlay?.querySelectorAll("rect") ?? [])].map((rect) => ({
				isPart: rect.getAttribute("data-testid") === "part-outline",
				strokeWidth: rect.getAttribute("stroke-width"),
			})),
		};
	};

	it("halves the stroke at 200% for an object's outline, which states no width of its own", () => {
		expect(renderOutlineStrokes(selectionOf(["tile-1"]))).toEqual({
			overlay: "0.75",
			rects: [{ isPart: false, strokeWidth: null }],
		});
	});

	it("halves the stroke at 200% for a picked part's outline, which states no width of its own", () => {
		expect(
			renderOutlineStrokes(
				selectionOf(["tile-1"], {
					kind: "cell",
					ranges: [{ anchorId: "a", focusId: "a" }],
				}),
			),
		).toEqual({
			overlay: "0.75",
			rects: [{ isPart: true, strokeWidth: null }],
		});
	});
});
