// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CanvasZoomStore } from "../../../../../rendering/objects/CanvasZoomStoreContext";
import {
	CanvasZoomStoreContext,
	useCanvasZoomStoreContext,
} from "../../../../../rendering/objects/CanvasZoomStoreContext";
import { useLabelBackdropStoreContext } from "../../../../../rendering/objects/LabelBackdropStoreContext";
import { createObjectComponentRegistry } from "../../../../../rendering/objects/registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../../../rendering/objects/registry/ObjectComponentRegistryContext";
import type { Viewport } from "../../../../../rendering/Viewport";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../../states/objects/connector/ConnectorMapper";
import { registerFrameLabelBackdrop } from "../../../../__tests__/support/registerFrameLabelBackdrop";
import type { EnteredCanvas } from "../../../../CanvasTypes";
import { testReducerRegistries } from "../../../../reducer/__tests__/support/dispatch";
import { rectDoc } from "../../../../reducer/__tests__/support/fixtures";
import {
	TEST_VIEWPORT,
	docOf,
	frameDoc,
	innerDoc,
	insideFrame,
} from "../../../../reducer/__tests__/support/nestedCanvas";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { calcEnteredCanvasRegion } from "../../../../utils/enteredCanvas/calcEnteredCanvasRegion";
import { EnteredCanvasSurroundings } from "../EnteredCanvasSurroundings";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Probe = ({ id }: { id: string }) => <rect data-probe={id} />;

/** Shows what an outer object reads: its zoom, and the backdrops of to-frame's label. */
const StoresProbe = () => {
	const zoomStore = useCanvasZoomStoreContext();
	const backdropStore = useLabelBackdropStoreContext();
	return (
		<rect
			data-stores-probe=""
			data-zoom={zoomStore?.getZoom()}
			data-label-layers={JSON.stringify(backdropStore?.getLayers("to-frame"))}
		/>
	);
};

const componentRegistry = createObjectComponentRegistry();
componentRegistry.register("rect", Probe);
componentRegistry.register("frame", StoresProbe);
componentRegistry.register("canvas", Probe);

/** Two rects either side of frame-1, one far off, and a connector to the frame. */
const surroundedFrameDoc = () =>
	docOf(
		rectDoc("beside", 0, 0),
		rectDoc("far-off", 5000, 0),
		frameDoc("frame-1", innerDoc()),
		{
			id: "to-frame",
			type: "connector",
			source: { owner: { id: "beside" }, anchor: { kind: "center" } },
			target: { owner: { id: "frame-1" }, anchor: { kind: "center" } },
		},
	);

const enteredCanvasOf = (): EnteredCanvas => {
	const { enteredCanvas } = insideFrame(surroundedFrameDoc());
	if (enteredCanvas === null) {
		throw new Error("frame-1 was not entered");
	}
	return enteredCanvas;
};

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	container = document.createElement("div");
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
});

/** The canvas's own zoom store, at the zoom of the document being edited. */
const workingZoomStore: CanvasZoomStore = {
	subscribe: () => () => {},
	getZoom: () => 0.5,
	isSnapshotRendering: () => false,
};

const render = (
	enteredCanvas: EnteredCanvas,
	outerViewport: Viewport = TEST_VIEWPORT,
	registries: CanvasRegistries = testReducerRegistries,
): void => {
	act(() =>
		root.render(
			<CanvasRegistriesContext value={registries}>
				<ObjectComponentRegistryContext value={componentRegistry}>
					<CanvasZoomStoreContext value={workingZoomStore}>
						<svg>
							<EnteredCanvasSurroundings
								enteredCanvas={enteredCanvas}
								outerViewport={outerViewport}
								outerTransform="scale(4)"
								outerSurface="#ffffff"
								background="#e8f0ff"
							/>
						</svg>
					</CanvasZoomStoreContext>
				</ObjectComponentRegistryContext>
			</CanvasRegistriesContext>,
		),
	);
};

const drawnIds = (): string[] =>
	[...container.querySelectorAll("[data-outer-document] [data-probe]")].map(
		(probe) => probe.getAttribute("data-probe") ?? "",
	);

describe("EnteredCanvasSurroundings", () => {
	it("draws the outer objects on screen, the entered frame left out", () => {
		render(enteredCanvasOf());
		expect(drawnIds()).toEqual(["beside"]);
	});

	it("still draws a connector attached to the frame", () => {
		render(enteredCanvasOf());
		expect(
			container.querySelector('[data-outer-document] [data-id="to-frame"]'),
		).not.toBeNull();
	});

	it("gives the outer objects the zoom they are seen at, and the backdrops of their own labels", () => {
		const { outer, fit, ...rest } = enteredCanvasOf();
		// A frame painting a backdrop under everything the viewport shows, and a
		// label on the connector over it.
		const enteredCanvas: EnteredCanvas = {
			...rest,
			fit,
			outer: {
				...outer,
				objects: {
					...outer.objects,
					backdrop: {
						id: "backdrop",
						type: "frame",
						cx: 0,
						cy: 0,
						width: 2000,
						height: 2000,
						rotation: 0,
						scaleX: 1,
						scaleY: 1,
						fill: "#ff0000",
						fillOpacity: 0.5,
					} as unknown as ObjectState,
					"to-frame": {
						...outer.objects["to-frame"],
						...connectorLabelToState({ text: "Label" }),
					} as unknown as ObjectState,
				},
				rootIds: ["backdrop", ...outer.rootIds],
			},
		};
		const registries = createTestRegistries();
		registerFrameLabelBackdrop(registries);

		render(enteredCanvas, TEST_VIEWPORT, registries);

		expect(fit.scale).toBeLessThan(1);
		const probe = container.querySelector("[data-stores-probe]");
		expect(Number(probe?.getAttribute("data-zoom"))).toBeCloseTo(
			0.5 / fit.scale,
			10,
		);
		expect(
			JSON.parse(probe?.getAttribute("data-label-layers") ?? "null"),
		).toEqual([{ fill: "#ff0000", fillOpacity: 0.5 }]);
	});

	it("draws the region over the outer document, where the frame lies", () => {
		const enteredCanvas = enteredCanvasOf();
		render(enteredCanvas);
		const region = container.querySelector("[data-entered-canvas-region]");
		expect(region?.previousElementSibling).toBe(
			container.querySelector("[data-outer-document]"),
		);
		const { left, top } = calcEnteredCanvasRegion(enteredCanvas);
		const surface = region?.querySelector('[fill="#e8f0ff"]');
		expect(Number(surface?.getAttribute("x"))).toBeCloseTo(left, 8);
		expect(Number(surface?.getAttribute("y"))).toBeCloseTo(top, 8);
	});

	it("goes through the outer objects again only for a pan that brings one in or out", () => {
		const enteredCanvas = enteredCanvasOf();
		render(enteredCanvas);
		// ObjectsRenderer looks a component up for every object it goes through,
		// whether or not the object itself then renders again.
		const lookUpComponent = vi.spyOn(componentRegistry, "get");
		render(enteredCanvas, { ...TEST_VIEWPORT, minX: TEST_VIEWPORT.minX + 1 });
		expect(lookUpComponent).not.toHaveBeenCalled();

		// Panned over to the far one: it comes in, and the near one goes.
		render(enteredCanvas, { ...TEST_VIEWPORT, minX: 4900 });
		expect(lookUpComponent).toHaveBeenCalled();
		expect(drawnIds()).toEqual(["far-off"]);
		lookUpComponent.mockRestore();
	});
});
