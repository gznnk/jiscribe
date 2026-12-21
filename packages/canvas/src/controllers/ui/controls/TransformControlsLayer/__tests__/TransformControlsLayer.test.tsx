// @vitest-environment jsdom

import {
	ConnectorFeatures,
	PolygonFeatures,
	PolylineFeatures,
} from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { VERTEX_PART_KIND } from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { TransformControls } from "../../TransformControls";
import { TransformControlsLayer } from "../TransformControlsLayer";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

const render = (element: React.ReactElement): HTMLElement => {
	const container = document.createElement("div");
	root?.unmount();
	root = createRoot(container);
	act(() => root?.render(<svg>{element}</svg>));
	return container;
};

/** A triangle whose vertices' bounding box is 100x50 centered at (50, 25) */
const polygon = {
	id: "poly",
	type: "polygon",
	features: PolygonFeatures,
	points: [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 50, y: 50 },
	],
} as unknown as ObjectState;

const polyline = {
	id: "poly",
	type: "polyline",
	features: PolylineFeatures,
	points: [
		{ x: 0, y: 0 },
		{ x: 100, y: 50 },
	],
} as unknown as ObjectState;

const connector = {
	id: "poly",
	type: "connector",
	features: ConnectorFeatures,
	points: [{ x: 50, y: 50 }],
	source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
	target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
} as unknown as ObjectState;

const renderLayer = (
	object: ObjectState,
	{
		selectionPolyRotation = null,
		isVertexDragging = false,
		selection = { objectIds: ["poly"], part: null },
	}: {
		selectionPolyRotation?: CanvasControllerState["selectionPolyRotation"];
		isVertexDragging?: boolean;
		selection?: CanvasSelection;
	} = {},
): HTMLElement =>
	render(
		<TransformControlsLayer
			selection={selection}
			objects={{ poly: object }}
			isTextEditing={false}
			selectionDragKind={null}
			selectionPolyRotation={selectionPolyRotation}
			isVertexDragging={isVertexDragging}
			transformDragAllowedSelectionTransforms={null}
		/>,
	);

const rotationKnobOf = (container: HTMLElement) =>
	container.querySelector('[data-action="rotation"]');

const knobPosition = (container: HTMLElement) => {
	const knob = rotationKnobOf(container);
	return {
		x: Number(knob?.getAttribute("cx")),
		y: Number(knob?.getAttribute("cy")),
	};
};

/** Where TransformControls itself puts the knob for `frame` */
const knobPositionFor = (frame: TransformedFrame) =>
	knobPosition(
		render(
			<TransformControls frame={frame} handles={{ resize: false }} rotatable />,
		),
	);

const BOUNDING_FRAME: TransformedFrame = {
	cx: 50,
	cy: 25,
	width: 100,
	height: 50,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
};

describe("TransformControlsLayer: a single polygon or polyline", () => {
	it.each([
		["polygon", polygon],
		["polyline", polyline],
	])(
		"draws the rotation knob and no resize handle on a %s",
		(_type, object) => {
			const container = renderLayer(object);

			expect(rotationKnobOf(container)).not.toBeNull();
			expect(
				container.querySelectorAll('[data-action^="resize:"]'),
			).toHaveLength(0);
		},
	);

	it("puts the knob on the vertices' bounding box", () => {
		const layerKnob = knobPosition(renderLayer(polygon));

		expect(layerKnob).toEqual(knobPositionFor(BOUNDING_FRAME));
	});

	it("puts the knob on a curve's bounding box where it bulges past the vertices", () => {
		// The cubic from (0, 0) to (100, 0) with both handles 60 up reaches y = -45
		const curvedPolyline = {
			id: "poly",
			type: "polyline",
			features: PolylineFeatures,
			points: [
				{ x: 0, y: 0, handleOut: { x: 0, y: -60 } },
				{ x: 100, y: 0, handleIn: { x: 0, y: -60 } },
			],
		} as unknown as ObjectState;
		const curveFrame: TransformedFrame = {
			...BOUNDING_FRAME,
			cy: -22.5,
			height: 45,
		};

		const layerKnob = knobPosition(renderLayer(curvedPolyline));
		const expectedKnob = knobPositionFor(curveFrame);

		expect(layerKnob.x).toBeCloseTo(expectedKnob.x, 1);
		expect(layerKnob.y).toBeCloseTo(expectedKnob.y, 0);
	});

	it("puts the knob on the frame turned by the selection's poly rotation", () => {
		// Turned a quarter, the triangle's 100x50 box is 50 wide and 100 high
		const turnedFrame: TransformedFrame = {
			...BOUNDING_FRAME,
			width: 50,
			height: 100,
			rotation: 90,
		};
		const layerKnob = knobPosition(
			renderLayer(polygon, {
				selectionPolyRotation: { objectId: "poly", rotation: 90 },
			}),
		);
		const expectedKnob = knobPositionFor(turnedFrame);

		expect(layerKnob.x).toBeCloseTo(expectedKnob.x, 9);
		expect(layerKnob.y).toBeCloseTo(expectedKnob.y, 9);
		expect(layerKnob).not.toEqual(knobPositionFor(BOUNDING_FRAME));
	});

	it("ignores a poly rotation naming another object", () => {
		const layerKnob = knobPosition(
			renderLayer(polygon, {
				selectionPolyRotation: { objectId: "other", rotation: 90 },
			}),
		);

		expect(layerKnob).toEqual(knobPositionFor(BOUNDING_FRAME));
	});

	it("keeps the knob while a vertex is picked", () => {
		const container = renderLayer(polygon, {
			selection: {
				objectIds: ["poly"],
				part: {
					kind: VERTEX_PART_KIND,
					ranges: [{ anchorId: "1", focusId: "1" }],
				},
			},
		});

		expect(rotationKnobOf(container)).not.toBeNull();
	});

	it("draws nothing while a vertex or a midpoint is dragged", () => {
		const container = renderLayer(polygon, { isVertexDragging: true });

		expect(container.querySelector('[data-kind="control"]')).toBeNull();
	});

	it("draws nothing on a single connector", () => {
		const container = renderLayer(connector);

		expect(container.querySelector('[data-kind="control"]')).toBeNull();
	});
});
