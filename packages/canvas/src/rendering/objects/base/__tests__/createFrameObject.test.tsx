// @vitest-environment jsdom

import {
	DEFAULT_FILL,
	DEFAULT_FILL_OPACITY,
	DEFAULT_STROKE_OPACITY,
	DEFAULT_STROKE_WIDTH,
	BODY_TEXT_SLOT_ID,
	AUTO_COLOR,
	createObjectShapeStyleDefaultsRegistry,
} from "@jiscribe/doc";
import type { ObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createLabelBackdropStore } from "../../../../controllers/hooks/utils/createLabelBackdropStore";
import {
	createTextSlotPartKindDefinition,
	placeTextSlotRegions,
} from "../../../../controllers/parts/kinds/textSlotPartKind";
import { theme } from "../../../../foundation/theme/themeTokens";
import type { FillStyleState } from "../../../../states/objects/base/FillStyleState";
import type { LabelTextStyleState } from "../../../../states/objects/base/LabelTextStyleState";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { StrokeStyleState } from "../../../../states/objects/base/StrokeStyleState";
import type { TextStyleState } from "../../../../states/objects/base/TextStyleState";
import { readTransformedFrame } from "../../../../states/objects/utils/readTransformedFrame";
import { FontsLoadedNonceContext } from "../../FontsLoadedNonceContext";
import type { LabelBackdropStore } from "../../LabelBackdropStoreContext";
import { LabelBackdropStoreContext } from "../../LabelBackdropStoreContext";
import { createObjectPartKindRegistry } from "../../registry/ObjectPartKindRegistry";
import type { ObjectPartKindRegistry } from "../../registry/ObjectPartKindRegistry";
import { ObjectPartKindRegistryContext } from "../../registry/ObjectPartKindRegistryContext";
import { ObjectShapeStyleDefaultsRegistryContext } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { createSvgTransform } from "../../utils/createSvgTransform";
import { createFrameObject } from "../createFrameObject";
import type {
	FrameShapeProps,
	FrameTextOverlayProps,
} from "../createFrameObject";
import type * as TextOverlayModule from "../TextOverlay";

/**
 * What a frame shape re-renders for. `draw` and the slot overlays measure text
 * while they render, so a font landing after the first paint has to reach them
 * through FontsLoadedNonceContext — the component's memo stops everything else.
 */

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const overlayRenderCount = vi.hoisted(() => ({ value: 0 }));
/** The props each slot's overlay last rendered with, keyed by slot id. */
const overlayPropsBySlotId = vi.hoisted(
	() => new Map<string, FrameTextOverlayProps>(),
);

// Stands in for the real overlay only to count its renders, keeping the memo it
// is wrapped in: what is asserted is that a nonce-driven re-render of the parent
// still stops there.
vi.mock("../TextOverlay", async (importOriginal) => {
	const actual = await importOriginal<typeof TextOverlayModule>();
	const { memo } = await import("react");
	return {
		...actual,
		TextOverlay: memo((props: FrameTextOverlayProps) => {
			overlayRenderCount.value += 1;
			overlayPropsBySlotId.set(props.textSlotId, props);
			return null;
		}),
	};
});

// Spied on to see that a render reads the transform without building the frame,
// which may copy the whole state (for a type without turnAndFlip holding stray
// turn fields, say).
vi.mock(
	"../../../../states/objects/utils/readTransformedFrame",
	async (importOriginal) => {
		const actual = await importOriginal<
			{ readTransformedFrame: typeof readTransformedFrame } & object
		>();
		return {
			...actual,
			readTransformedFrame: vi.fn(actual.readTransformedFrame),
		};
	},
);

type ProbeState = ObjectState &
	TransformedFrame &
	StrokeStyleState &
	FillStyleState &
	Partial<TextStyleState> &
	LabelTextStyleState;

const probeState: ProbeState = {
	id: "frame-1",
	type: "rect",
	cx: 0,
	cy: 0,
	width: 100,
	height: 50,
	scaleX: 1,
	scaleY: 1,
	rotation: 0,
	features: { type: "rect", geometry: "rect", text: "body" },
	text: { [BODY_TEXT_SLOT_ID]: { text: "hello" } },
};

/**
 * Mounts one frame shape and lets the test drive the nonce the tree is given.
 *
 * `shapeStyleDefaults` stands in for the canvas's own registry, so a test can
 * see what a type's declared defaults do to a state that omits the field; the
 * empty default registry leaves every omission on the shared last resort.
 */
const renderFrameShape = (options?: {
	state?: ProbeState;
	shapeStyleDefaults?: ObjectShapeStyleDefaultsRegistry;
	partKinds?: ObjectPartKindRegistry;
	labelBackdropStore?: LabelBackdropStore;
}) => {
	const drawCount = { value: 0 };
	const drawnShape: { value: FrameShapeProps | null } = { value: null };
	const state = options?.state ?? probeState;
	const shapeStyleDefaults =
		options?.shapeStyleDefaults ?? createObjectShapeStyleDefaultsRegistry();
	const partKinds = options?.partKinds ?? createObjectPartKindRegistry();
	const FrameShape = createFrameObject<ProbeState>((drawState, shape) => {
		drawCount.value += 1;
		drawnShape.value = shape;
		// Only the attributes a bare SVG element accepts: the real shapes hand the
		// resolved colors to an emotion element, which is beside the point here.
		return (
			<rect
				data-kind={shape["data-kind"]}
				data-id={shape["data-id"]}
				transform={shape.transform}
				width={drawState.width}
				height={drawState.height}
			/>
		);
	});
	const container = document.createElement("div");
	const root = createRoot(container);
	return {
		drawCount,
		drawnShape,
		container,
		render: (nonce: number): void => {
			act(() =>
				root.render(
					<ObjectShapeStyleDefaultsRegistryContext value={shapeStyleDefaults}>
						<ObjectPartKindRegistryContext value={partKinds}>
							<FontsLoadedNonceContext value={nonce}>
								<LabelBackdropStoreContext
									value={options?.labelBackdropStore ?? null}
								>
									<svg>
										<FrameShape {...state} />
									</svg>
								</LabelBackdropStoreContext>
							</FontsLoadedNonceContext>
						</ObjectPartKindRegistryContext>
					</ObjectShapeStyleDefaultsRegistryContext>,
				),
			);
		},
		unmount: () => act(() => root.unmount()),
	};
};

/** A registry answering for the probe's own type and nothing else. */
const registryFor = (
	defaults: Parameters<ObjectShapeStyleDefaultsRegistry["register"]>[1],
): ObjectShapeStyleDefaultsRegistry => {
	const registry = createObjectShapeStyleDefaultsRegistry();
	registry.register(probeState.type, defaults);
	return registry;
};

describe("createFrameObject", () => {
	beforeEach(() => {
		overlayRenderCount.value = 0;
		overlayPropsBySlotId.clear();
	});

	it("re-runs draw when the fonts-loaded nonce moves", () => {
		const shape = renderFrameShape();
		shape.render(0);
		const drawnBefore = shape.drawCount.value;

		shape.render(1);

		expect(shape.drawCount.value).toBe(drawnBefore + 1);
		shape.unmount();
	});

	it("holds its memo when the tree re-renders with the same nonce", () => {
		const shape = renderFrameShape();
		shape.render(0);
		const drawnBefore = shape.drawCount.value;

		shape.render(0);
		shape.render(0);

		expect(shape.drawCount.value).toBe(drawnBefore);
		shape.unmount();
	});

	it("draws the type's own fill where the state omits one", () => {
		const shape = renderFrameShape({
			shapeStyleDefaults: registryFor({ fill: AUTO_COLOR }),
		});
		shape.render(0);

		expect(shape.drawnShape.value?.fillColor).toBe(theme.objectSurface);
		shape.unmount();
	});

	it("draws the type's own stroke width where the state omits one", () => {
		const shape = renderFrameShape({
			shapeStyleDefaults: registryFor({ strokeWidth: 4 }),
		});
		shape.render(0);

		expect(shape.drawnShape.value?.strokeWidth).toBe(4);
		shape.unmount();
	});

	it("falls to the shared last resort for a type declaring nothing", () => {
		const shape = renderFrameShape();
		shape.render(0);

		expect(shape.drawnShape.value?.strokeWidth).toBe(DEFAULT_STROKE_WIDTH);
		expect(shape.drawnShape.value?.fillColor).toBe(DEFAULT_FILL);
		shape.unmount();
	});

	it("draws fully opaque where neither the state nor the type states an opacity", () => {
		const shape = renderFrameShape();
		shape.render(0);

		expect(shape.drawnShape.value?.fillAlpha).toBe(DEFAULT_FILL_OPACITY);
		expect(shape.drawnShape.value?.strokeAlpha).toBe(DEFAULT_STROKE_OPACITY);
		shape.unmount();
	});

	it("draws the opacities the state states", () => {
		const shape = renderFrameShape({
			state: { ...probeState, fillOpacity: 0.4, strokeOpacity: 0.7 },
		});
		shape.render(0);

		expect(shape.drawnShape.value?.fillAlpha).toBe(0.4);
		expect(shape.drawnShape.value?.strokeAlpha).toBe(0.7);
		shape.unmount();
	});

	it("draws the type's own opacities where the state omits them", () => {
		const shape = renderFrameShape({
			shapeStyleDefaults: registryFor({
				fillOpacity: 0.5,
				strokeOpacity: 0.25,
			}),
		});
		shape.render(0);

		expect(shape.drawnShape.value?.fillAlpha).toBe(0.5);
		expect(shape.drawnShape.value?.strokeAlpha).toBe(0.25);
		shape.unmount();
	});

	it("lets the state's own fill win over the type's", () => {
		const shape = renderFrameShape({
			state: { ...probeState, fill: "#ff0000" },
			shapeStyleDefaults: registryFor({ fill: AUTO_COLOR }),
		});
		shape.render(0);

		expect(shape.drawnShape.value?.fillColor).toBe("#ff0000");
		shape.unmount();
	});

	it("leaves the text overlay's own memo intact, the region not having moved", () => {
		const shape = renderFrameShape();
		shape.render(0);
		const overlaysBefore = overlayRenderCount.value;

		shape.render(1);

		expect(shape.drawCount.value).toBeGreaterThan(0);
		expect(overlayRenderCount.value).toBe(overlaysBefore);
		shape.unmount();
	});

	it("asks a slots type's text slot kind for its regions once per render, however many slots it has", () => {
		const cellRegion = (column: number) => ({
			x: -50 + column * 25,
			y: -25,
			width: 25,
			height: 50,
		});
		const regions = vi.fn(() => ({
			c0: cellRegion(0),
			c1: cellRegion(1),
			c2: cellRegion(2),
			c3: cellRegion(3),
		}));
		const partKinds = createObjectPartKindRegistry();
		partKinds.register("table", [
			placeTextSlotRegions(
				"table",
				createTextSlotPartKindDefinition({ regions }),
			),
		]);
		const shape = renderFrameShape({
			state: {
				...probeState,
				type: "table",
				features: { type: "table", geometry: "rect", text: "slots" },
				text: {
					c0: { text: "a" },
					c1: { text: "b" },
					c2: { text: "c" },
					c3: { text: "d" },
				},
			},
			partKinds,
		});

		shape.render(0);
		expect(regions).toHaveBeenCalledTimes(1);
		expect(overlayPropsBySlotId.get("c2")).toMatchObject(cellRegion(2));
		expect(overlayPropsBySlotId.get("c3")).toMatchObject(cellRegion(3));

		// A face landing re-measures: the regions are asked again, once.
		shape.render(1);
		expect(regions).toHaveBeenCalledTimes(2);
		shape.unmount();
	});

	describe("the transform it is drawn with", () => {
		const turnedState: ProbeState = {
			...probeState,
			cx: 10,
			cy: 20,
			rotation: 30,
			scaleX: -1,
			scaleY: 1,
		};

		/** The `transform` the shape was handed for one render of `state`. */
		const drawTransformOf = (state: ProbeState): string | undefined => {
			const shape = renderFrameShape({ state });
			shape.render(0);
			const transform = shape.drawnShape.value?.transform;
			shape.unmount();
			return transform;
		};

		it("turns and flips a type with turnAndFlip by its own fields", () => {
			expect(
				drawTransformOf({
					...turnedState,
					features: { type: "rect", geometry: "rect", transform: true },
				}),
			).toBe(createSvgTransform(-1, 1, 30, 10, 20));
		});

		it("draws a type without turnAndFlip unturned, whatever stray turn fields it holds", () => {
			expect(
				drawTransformOf({
					...turnedState,
					features: {
						type: "tile",
						geometry: "point",
						transform: {},
					},
				}),
			).toBe(createSvgTransform(1, 1, 0, 10, 20));
		});

		it("reads it without building the frame, which may copy the state", () => {
			vi.mocked(readTransformedFrame).mockClear();

			drawTransformOf({
				...turnedState,
				features: {
					type: "tile",
					geometry: "point",
					transform: {},
				},
			});

			expect(readTransformedFrame).not.toHaveBeenCalled();
		});
	});

	describe("a label text type", () => {
		const captionRegion = { x: -20, y: 29, width: 40, height: 28 };
		const captionKinds = (): ObjectPartKindRegistry => {
			const partKinds = createObjectPartKindRegistry();
			partKinds.register("captioned", [
				placeTextSlotRegions(
					"captioned",
					createTextSlotPartKindDefinition({ region: () => captionRegion }),
				),
			]);
			return partKinds;
		};
		const captioned = (over: Partial<ProbeState> = {}): ProbeState => ({
			...probeState,
			type: "captioned",
			features: { type: "captioned", geometry: "rect", text: "label" },
			...over,
		});
		/** The painted box: the one rect in the overlays' group, ahead of the text. */
		const readFill = (container: HTMLElement): SVGRectElement | null =>
			container.querySelector('g[data-canvas-export="flatten"] > rect');

		it("paints the caption's box in its labelFill, under no data-kind and taking no pointer", () => {
			const shape = renderFrameShape({
				state: captioned({ labelFill: "#ff0000" }),
				partKinds: captionKinds(),
			});
			shape.render(0);

			const fill = readFill(shape.container);
			expect(fill?.getAttribute("x")).toBe("-20");
			expect(fill?.getAttribute("y")).toBe("29");
			expect(fill?.getAttribute("width")).toBe("40");
			expect(fill?.getAttribute("height")).toBe("28");
			expect(fill?.style.fill).toBe("rgb(255, 0, 0)");
			expect(fill?.getAttribute("pointer-events")).toBe("none");
			expect(fill?.hasAttribute("data-kind")).toBe(false);
			expect(overlayPropsBySlotId.get(BODY_TEXT_SLOT_ID)).toMatchObject(
				captionRegion,
			);
			shape.unmount();
		});

		it("knocks out in the page's color where labelFill is omitted or auto and no backdrop lies under it", () => {
			for (const labelFill of [undefined, AUTO_COLOR]) {
				const shape = renderFrameShape({
					state: captioned({ labelFill }),
					partKinds: captionKinds(),
				});
				shape.render(0);

				// No DocumentSurfaceContext provider: the theme's canvas color.
				expect(readFill(shape.container)?.style.fill).toBe(theme.canvasBg);
				shape.unmount();
			}
		});

		it("paints the backdrop the canvas keeps under the shape's own id over the knockout", () => {
			const labelBackdropStore = createLabelBackdropStore();
			labelBackdropStore.replaceLayers(
				new Map([
					[probeState.id, [{ fill: "rgb(0, 0, 255)", fillOpacity: 0.5 }]],
				]),
			);
			const shape = renderFrameShape({
				state: captioned(),
				partKinds: captionKinds(),
				labelBackdropStore,
			});
			shape.render(0);

			const layer = shape.container.querySelector<SVGRectElement>(
				'g[data-canvas-export="flatten"] > g > rect',
			);
			expect(layer?.getAttribute("x")).toBe("-20");
			expect(layer?.getAttribute("y")).toBe("29");
			expect(layer?.style.fill).toBe("rgb(0, 0, 255)");
			expect(readFill(shape.container)?.style.fill).toBe(theme.canvasBg);
			shape.unmount();
		});

		it("paints nothing behind an empty caption", () => {
			const shape = renderFrameShape({
				state: captioned({ text: { [BODY_TEXT_SLOT_ID]: { text: "" } } }),
				partKinds: captionKinds(),
			});
			shape.render(0);

			expect(readFill(shape.container)).toBeNull();
			shape.unmount();
		});

		it("paints no box behind an innerLabel caption, which sits on the shape's own fill", () => {
			const shape = renderFrameShape({
				state: captioned({
					features: {
						type: "captioned",
						geometry: "rect",
						text: "innerLabel",
					},
				}),
				partKinds: captionKinds(),
			});
			shape.render(0);

			expect(readFill(shape.container)).toBeNull();
			expect(overlayPropsBySlotId.get(BODY_TEXT_SLOT_ID)).toMatchObject(
				captionRegion,
			);
			shape.unmount();
		});

		it("paints no box for a body type, whatever it states", () => {
			const shape = renderFrameShape({
				state: { ...probeState, labelFill: "#ff0000" },
			});
			shape.render(0);

			expect(readFill(shape.container)).toBeNull();
			shape.unmount();
		});
	});
});
