// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasZoomStore } from "../../../objects/CanvasZoomStoreContext";
import {
	CanvasZoomStoreContext,
	useCanvasZoomStoreContext,
} from "../../../objects/CanvasZoomStoreContext";
import {
	DocumentSurfaceContext,
	useDocumentSurface,
} from "../../../objects/DocumentSurfaceContext";
import type { LabelBackdropStore } from "../../../objects/LabelBackdropStoreContext";
import {
	LabelBackdropStoreContext,
	useLabelBackdropStoreContext,
} from "../../../objects/LabelBackdropStoreContext";
import { createObjectComponentRegistry } from "../../../objects/registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../objects/registry/ObjectComponentRegistryContext";
import { EnteredCanvasRegion } from "../EnteredCanvasRegion";
import { OuterDocument } from "../OuterDocument";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const createBackdropStore = (): LabelBackdropStore => ({
	subscribe: () => () => {},
	getLayers: () => [],
});

const outerBackdropStore = createBackdropStore();

/** Draws what an outer object reads from its contexts, so a test can see it. */
const ContextProbe = ({ id }: { id: string }) => {
	const zoomStore = useCanvasZoomStoreContext();
	const surface = useDocumentSurface();
	const backdropStore = useLabelBackdropStoreContext();
	return (
		<rect
			data-probe={id}
			data-zoom={zoomStore?.getZoom()}
			data-is-snapshot-rendering={String(zoomStore?.isSnapshotRendering())}
			data-surface={surface}
			data-has-outer-backdrop-store={String(
				backdropStore === outerBackdropStore,
			)}
		/>
	);
};

const componentRegistry = createObjectComponentRegistry();
componentRegistry.register("probe", ContextProbe);

const workingZoomStore: CanvasZoomStore = {
	subscribe: () => () => {},
	getZoom: () => 0.5,
	isSnapshotRendering: () => false,
};
const workingBackdropStore = createBackdropStore();

const OBJECTS = {
	outer: { id: "outer", type: "probe" } as unknown as ObjectState,
};
const ROOT_IDS = ["outer"];
const RENDERED_OBJECT_IDS: ReadonlySet<string> = new Set(ROOT_IDS);

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	container = document.createElement("div");
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
});

const render = (
	children: React.ReactNode,
	zoomStore: CanvasZoomStore = workingZoomStore,
): void => {
	act(() =>
		root.render(
			<ObjectComponentRegistryContext value={componentRegistry}>
				<CanvasZoomStoreContext value={zoomStore}>
					<DocumentSurfaceContext value="rgb(1, 2, 3)">
						<LabelBackdropStoreContext value={workingBackdropStore}>
							<svg>{children}</svg>
						</LabelBackdropStoreContext>
					</DocumentSurfaceContext>
				</CanvasZoomStoreContext>
			</ObjectComponentRegistryContext>,
		),
	);
};

const outerDocument = (transform = "scale(4) translate(0 0)") => (
	<OuterDocument
		objects={OBJECTS}
		rootIds={ROOT_IDS}
		renderedObjectIds={RENDERED_OBJECT_IDS}
		transform={transform}
		scale={4}
		surface="rgb(9, 9, 9)"
		labelBackdropStore={outerBackdropStore}
	/>
);

describe("OuterDocument", () => {
	it("draws the outer objects dimmed, in their own space, out of export and of the accessibility tree", () => {
		render(outerDocument("scale(4) translate(-10 -20)"));

		const group = container.querySelector("[data-outer-document]");
		expect(group?.getAttribute("transform")).toBe(
			"scale(4) translate(-10 -20)",
		);
		expect(group?.getAttribute("opacity")).toBe("0.4");
		expect(group?.getAttribute("data-canvas-export")).toBe("exclude");
		expect(group?.getAttribute("aria-hidden")).toBe("true");
		expect(group?.querySelector('[data-probe="outer"]')).not.toBeNull();
	});

	it("gives the outer objects their own surface, their own backdrops and the zoom they are seen at", () => {
		render(outerDocument());

		const probe = container.querySelector('[data-probe="outer"]');
		expect(probe?.getAttribute("data-surface")).toBe("rgb(9, 9, 9)");
		expect(probe?.getAttribute("data-has-outer-backdrop-store")).toBe("true");
		expect(probe?.getAttribute("data-zoom")).toBe("2");
	});

	it("keeps the outer objects drawn as on screen while an export, which leaves them out, runs", () => {
		render(outerDocument(), {
			...workingZoomStore,
			isSnapshotRendering: () => true,
		});

		expect(
			container
				.querySelector('[data-probe="outer"]')
				?.getAttribute("data-is-snapshot-rendering"),
		).toBe("false");
	});
});

describe("EnteredCanvasRegion", () => {
	const region = { x: 1, y: 2, width: 300, height: 200 };

	it("paints the document's background over the region under the outline", () => {
		render(<EnteredCanvasRegion region={region} background="#e8f0ff" />);

		const group = container.querySelector("[data-entered-canvas-region]");
		expect(group?.getAttribute("data-canvas-export")).toBe("exclude");
		const [surface, outline] = [...(group?.children ?? [])];
		expect(surface.getAttribute("fill")).toBe("#e8f0ff");
		for (const rect of [surface, outline]) {
			expect(
				["x", "y", "width", "height"].map((name) => rect.getAttribute(name)),
			).toEqual(["1", "2", "300", "200"]);
		}
	});

	it("draws the outline alone for a document without a background, the page showing through", () => {
		render(<EnteredCanvasRegion region={region} background={undefined} />);

		const group = container.querySelector("[data-entered-canvas-region]");
		expect(group?.children).toHaveLength(1);
		expect(group?.querySelector("[fill]")).toBeNull();
	});
});
