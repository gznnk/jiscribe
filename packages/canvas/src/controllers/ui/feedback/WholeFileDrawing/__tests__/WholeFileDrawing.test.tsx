// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	CanvasZoomStoreContext,
	useCanvasZoomStoreContext,
	type CanvasZoomStore,
} from "../../../../../rendering/objects/CanvasZoomStoreContext";
import { useDocumentSurface } from "../../../../../rendering/objects/DocumentSurfaceContext";
import { useLabelBackdropStoreContext } from "../../../../../rendering/objects/LabelBackdropStoreContext";
import { createObjectComponentRegistry } from "../../../../../rendering/objects/registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../../../rendering/objects/registry/ObjectComponentRegistryContext";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../../states/objects/connector/ConnectorMapper";
import { registerFrameLabelBackdrop } from "../../../../__tests__/support/registerFrameLabelBackdrop";
import { projectWholeFileState } from "../../../../hooks/utils/projectWholeFileState";
import type { ExportableCanvasState } from "../../../../hooks/utils/resolveExportOptions";
import { testReducerRegistries } from "../../../../reducer/__tests__/support/dispatch";
import { rectDoc } from "../../../../reducer/__tests__/support/fixtures";
import {
	docOf,
	frameDoc,
	innerDoc,
	insideFrame,
} from "../../../../reducer/__tests__/support/nestedCanvas";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import type { SnapshotRenderScope } from "../../../../utils/SnapshotRenderScope";
import { WholeFileDrawing } from "../WholeFileDrawing";

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Shows what an object is drawn under: the zoom, the snapshot flag, the surface and to-frame's label backdrops. */
const Probe = ({ id }: { id: string }) => {
	const zoomStore = useCanvasZoomStoreContext();
	const surface = useDocumentSurface();
	const backdropStore = useLabelBackdropStoreContext();
	return (
		<rect
			data-probe={id}
			data-zoom={zoomStore?.getZoom()}
			data-is-snapshot={String(zoomStore?.isSnapshotRendering())}
			data-surface={surface}
			data-label-layers={JSON.stringify(backdropStore?.getLayers("to-frame"))}
		/>
	);
};

const componentRegistry = createObjectComponentRegistry();
componentRegistry.register("rect", Probe);
componentRegistry.register("frame", Probe);
componentRegistry.register("canvas", Probe);

/** The live drawing's store: the zoom of the nested document, no snapshot under way. */
const liveZoomStore: CanvasZoomStore = {
	subscribe: () => () => {},
	getZoom: () => 0.5,
	isSnapshotRendering: () => false,
};

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	// jsdom implements no matchMedia, which the device pixel ratio is watched with
	vi.stubGlobal("matchMedia", () => new EventTarget());
	container = document.createElement("div");
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	vi.unstubAllGlobals();
});

/** Two rects either side of frame-1, one far off, as projected from inside the frame. */
const projectedState = (): ExportableCanvasState =>
	projectWholeFileState(
		insideFrame(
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
			),
		),
		testReducerRegistries,
	);

let mountCount = 0;

/** Mounts a drawing of its own every time, as each snapshot does. */
const render = (
	state: ExportableCanvasState,
	renderScope: SnapshotRenderScope = "all",
	registries = testReducerRegistries,
) => {
	const svgRef = { current: null as SVGSVGElement | null };
	mountCount += 1;
	act(() =>
		root.render(
			<CanvasRegistriesContext value={registries}>
				<ObjectComponentRegistryContext value={componentRegistry}>
					<CanvasZoomStoreContext value={liveZoomStore}>
						<WholeFileDrawing
							key={mountCount}
							state={state}
							renderScope={renderScope}
							svgRef={svgRef}
						/>
					</CanvasZoomStoreContext>
				</ObjectComponentRegistryContext>
			</CanvasRegistriesContext>,
		),
	);
	return svgRef;
};

const drawnIds = (): string[] =>
	[...container.querySelectorAll("[data-probe]")].map(
		(probe) => probe.getAttribute("data-probe") ?? "",
	);

describe("WholeFileDrawing", () => {
	it("draws every object of the file into the svg it hands out, off screen ones and the frame included", () => {
		const svgRef = render(projectedState());
		expect(drawnIds()).toEqual(["beside", "far-off", "frame-1"]);
		expect(container.querySelector('[data-id="to-frame"]')).not.toBeNull();
		expect(svgRef.current).toBe(container.querySelector("svg"));
	});

	it("draws the ids of its render scope alone", () => {
		render(projectedState(), new Set(["far-off"]));
		expect(drawnIds()).toEqual(["far-off"]);
	});

	it("draws at the file's own zoom, always as a snapshot does", () => {
		const state = projectedState();
		render(state);
		const probe = container.querySelector('[data-probe="beside"]');
		expect(Number(probe?.getAttribute("data-zoom"))).toBeCloseTo(
			state.viewport.zoom,
			10,
		);
		expect(probe?.getAttribute("data-is-snapshot")).toBe("true");
	});

	it("works the label backdrops out for the file, within its render scope", () => {
		const state = projectedState();
		const registries = createTestRegistries();
		registerFrameLabelBackdrop(registries);
		const withBackdrop: ExportableCanvasState = {
			...state,
			objects: {
				...state.objects,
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
					...state.objects["to-frame"],
					...connectorLabelToState({ text: "Label" }),
				} as unknown as ObjectState,
			},
			rootIds: ["backdrop", ...state.rootIds],
		};
		const readLayers = () =>
			JSON.parse(
				container
					.querySelector('[data-probe="beside"]')
					?.getAttribute("data-label-layers") ?? "null",
			);

		render(withBackdrop, "all", registries);
		expect(readLayers()).toEqual([{ fill: "#ff0000", fillOpacity: 0.5 }]);

		render(withBackdrop, new Set(["beside", "to-frame"]), registries);
		expect(readLayers()).toEqual([]);
	});

	it("is hidden from assistive technology, and by nothing the drawing inherits", () => {
		document.body.append(container);
		render(projectedState());
		const svg = container.querySelector("svg")!;
		const layer = svg.parentElement!;
		expect(layer.getAttribute("aria-hidden")).toBe("true");
		expect(getComputedStyle(layer).opacity).toBe("0");
		for (const property of ["visibility", "pointer-events", "display"]) {
			const drawnValue = getComputedStyle(svg).getPropertyValue(property);
			expect([property, drawnValue]).not.toEqual([property, "hidden"]);
			expect([property, drawnValue]).not.toEqual([property, "none"]);
		}
		container.remove();
	});
});
