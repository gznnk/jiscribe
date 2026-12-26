// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import type { Rect } from "@jiscribe/geometry";
import { act, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { EmbeddedCanvasState } from "../../../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { CanvasZoomStore } from "../../../CanvasZoomStoreContext";
import {
	CanvasZoomStoreContext,
	useCanvasZoomStoreContext,
} from "../../../CanvasZoomStoreContext";
import {
	DocumentSurfaceContext,
	useDocumentSurface,
} from "../../../DocumentSurfaceContext";
import type { EmbeddedCanvasContentReader } from "../../../EmbeddedCanvasContentReaderContext";
import { EmbeddedCanvasContentReaderContext } from "../../../EmbeddedCanvasContentReaderContext";
import type { LabelBackdropStore } from "../../../LabelBackdropStoreContext";
import {
	LabelBackdropStoreContext,
	useLabelBackdropStoreContext,
} from "../../../LabelBackdropStoreContext";
import { createObjectComponentRegistry } from "../../../registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../registry/ObjectComponentRegistryContext";
import { EmbeddedCanvas } from "../EmbeddedCanvas";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

/** Draws what the embedded subtree reads from its contexts, so a test can see it. */
const ContextProbe = ({ id }: { id: string }) => {
	const zoomStore = useCanvasZoomStoreContext();
	const surface = useDocumentSurface();
	const backdropStore = useLabelBackdropStoreContext();
	return (
		<rect
			data-probe={id}
			data-zoom={zoomStore?.getZoom()}
			data-surface={surface}
			data-has-backdrop-store={String(backdropStore !== null)}
		/>
	);
};

/** Every zoom store a ZoomProbe was rendered with, in render order. */
const zoomStoresSeen: (CanvasZoomStore | null)[] = [];

/** Reads the zoom through the store's subscription, as useIsTextLegible does. */
const ZoomProbe = ({ id }: { id: string }) => {
	const zoomStore = useCanvasZoomStoreContext();
	zoomStoresSeen.push(zoomStore);
	const zoom = useSyncExternalStore(
		zoomStore?.subscribe ?? (() => () => {}),
		() => zoomStore?.getZoom() ?? 1,
	);
	return <rect data-probe={id} data-zoom={zoom} />;
};

const componentRegistry = createObjectComponentRegistry();
componentRegistry.register("probe", ContextProbe);
componentRegistry.register("zoomProbe", ZoomProbe);
componentRegistry.register("canvas", EmbeddedCanvas);

const outerZoomStore: CanvasZoomStore = {
	subscribe: () => () => {},
	getZoom: () => 2,
	isSnapshotRendering: () => false,
};

const outerBackdropStore: LabelBackdropStore = {
	subscribe: () => () => {},
	getLayers: () => [],
};

/** A reader answering one fixed content: a single probe object and the given box. */
const readerOf =
	(paddedContentBox: Rect | null): EmbeddedCanvasContentReader =>
	() => ({
		objects: {
			inner: { id: "inner", type: "probe" } as unknown as ObjectState,
		},
		rootIds: ["inner"],
		paddedContentBox,
	});

/** The tree a test mounts: a 100 × 50 frame with its top-left at (0, 0), in a canvas's contexts. */
const embeddedCanvasTree = (
	reader: EmbeddedCanvasContentReader | null,
	fields: Partial<EmbeddedCanvasState> = {},
) => {
	const state = {
		id: "frame",
		type: "canvas",
		cx: 50,
		cy: 25,
		width: 100,
		height: 50,
		doc: { version: 1, root: [] } as CanvasDoc,
		...fields,
	} as EmbeddedCanvasState;
	return (
		<ObjectComponentRegistryContext value={componentRegistry}>
			<CanvasZoomStoreContext value={outerZoomStore}>
				<DocumentSurfaceContext value="rgb(1, 2, 3)">
					<LabelBackdropStoreContext value={outerBackdropStore}>
						<EmbeddedCanvasContentReaderContext value={reader}>
							<svg>
								<EmbeddedCanvas {...state} />
							</svg>
						</EmbeddedCanvasContentReaderContext>
					</LabelBackdropStoreContext>
				</DocumentSurfaceContext>
			</CanvasZoomStoreContext>
		</ObjectComponentRegistryContext>
	);
};

const renderEmbeddedCanvas = (
	reader: EmbeddedCanvasContentReader | null,
	fields: Partial<EmbeddedCanvasState> = {},
): HTMLElement => {
	const container = document.createElement("div");
	root = createRoot(container);
	act(() => root?.render(embeddedCanvasTree(reader, fields)));
	return container;
};

const drawingOf = (container: HTMLElement): Element | null =>
	container.querySelector("[data-embedded-canvas-drawing]");

describe("EmbeddedCanvas", () => {
	it("scales a box larger than the frame down to fit, centred", () => {
		const container = renderEmbeddedCanvas(
			readerOf({ x: 0, y: 0, width: 200, height: 50 }),
		);

		expect(drawingOf(container)?.getAttribute("transform")).toBe(
			"translate(0 12.5) scale(0.5)",
		);
	});

	it("never scales up a box smaller than the frame, centring it as it is", () => {
		const container = renderEmbeddedCanvas(
			readerOf({ x: 10, y: 10, width: 20, height: 10 }),
		);

		expect(drawingOf(container)?.getAttribute("transform")).toBe(
			"translate(30 10) scale(1)",
		);
	});

	it("draws an empty document at scale 1 from the frame's top-left", () => {
		const container = renderEmbeddedCanvas(readerOf(null), { cx: 60, cy: 35 });

		expect(drawingOf(container)?.getAttribute("transform")).toBe(
			"translate(10 10) scale(1)",
		);
	});

	it("draws the inner objects with the zoom scaled by the fit and no backdrop store", () => {
		const container = renderEmbeddedCanvas(
			readerOf({ x: 0, y: 0, width: 200, height: 50 }),
			{ doc: { version: 1, background: "#ff0000", root: [] } },
		);

		const probe = container.querySelector('[data-probe="inner"]');
		expect(probe?.getAttribute("data-zoom")).toBe("1");
		expect(probe?.getAttribute("data-has-backdrop-store")).toBe("false");
		expect(drawingOf(container)?.contains(probe ?? null)).toBe(true);
	});

	it("draws a canvas inside it, each fit scaling the zoom again", () => {
		const middleDoc: CanvasDoc = { version: 1, root: [] };
		const innerDoc: CanvasDoc = { version: 1, root: [] };
		const contentOf = (object: object, width: number) => ({
			objects: { only: { id: "only", ...object } as unknown as ObjectState },
			rootIds: ["only"],
			paddedContentBox: { x: 0, y: 0, width, height: 50 },
		});
		const nested = {
			id: "nested",
			type: "canvas",
			cx: 100,
			cy: 25,
			width: 200,
			height: 50,
			doc: innerDoc,
		};
		const reader: EmbeddedCanvasContentReader = (doc) =>
			doc === middleDoc
				? contentOf(nested, 200)
				: contentOf({ id: "deep", type: "probe" }, 800);
		const container = renderEmbeddedCanvas(reader, { doc: middleDoc });

		// 2 on the main canvas, halved by the frame, quartered by the one inside it.
		expect(
			container.querySelector('[data-probe="deep"]')?.getAttribute("data-zoom"),
		).toBe("0.25");
		expect(
			new Set([...container.querySelectorAll("clipPath")].map(({ id }) => id))
				.size,
		).toBe(2);
	});

	it("keeps one zoom store across a resize and tells its subscribers the zoom moved", () => {
		const content = {
			objects: {
				inner: { id: "inner", type: "zoomProbe" } as unknown as ObjectState,
			},
			rootIds: ["inner"],
			paddedContentBox: { x: 0, y: 0, width: 200, height: 50 },
		};
		const reader: EmbeddedCanvasContentReader = () => content;
		zoomStoresSeen.length = 0;
		const container = renderEmbeddedCanvas(reader);
		const probe = () => container.querySelector('[data-probe="inner"]');
		expect(probe()?.getAttribute("data-zoom")).toBe("1");

		// Twice as wide: the 200-wide box now fits at scale 1, zoom 2 × 1.
		act(() =>
			root?.render(embeddedCanvasTree(reader, { cx: 100, width: 200 })),
		);

		expect(probe()?.getAttribute("data-zoom")).toBe("2");
		expect(new Set(zoomStoresSeen).size).toBe(1);
	});

	it("gives the inner objects the outer surface when the document has no background", () => {
		const container = renderEmbeddedCanvas(readerOf(null));

		expect(
			container
				.querySelector('[data-probe="inner"]')
				?.getAttribute("data-surface"),
		).toBe("rgb(1, 2, 3)");
	});

	it("paints the document's background over the frame, and nothing without one", () => {
		const withBackground = renderEmbeddedCanvas(readerOf(null), {
			doc: { version: 1, background: "#ff0000", root: [] },
		});
		expect(
			withBackground
				.querySelector('rect[fill="#ff0000"]')
				?.getAttribute("width"),
		).toBe("100");
		act(() => root?.unmount());

		const withoutBackground = renderEmbeddedCanvas(readerOf(null));
		expect(withoutBackground.querySelector("rect[fill]")).toBeNull();
	});

	it("clips the drawing to the frame by an id escaped from the object id", () => {
		const container = renderEmbeddedCanvas(readerOf(null), {
			id: 'a b"c',
		});

		const clipped = container.querySelector("[clip-path]");
		const clipPathId = /^url\(#(.+)\)$/.exec(
			clipped?.getAttribute("clip-path") ?? "",
		)?.[1];
		expect(clipPathId).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(
			container.querySelector(`clipPath[id="${clipPathId}"] rect`),
		).not.toBeNull();
		expect(clipped?.contains(drawingOf(container))).toBe(true);
	});

	it("keeps the outline out of export and takes the pointer on a rect over the whole frame", () => {
		const container = renderEmbeddedCanvas(readerOf(null));

		const hitRect = container.querySelector('[data-kind="object"]');
		expect(hitRect?.getAttribute("data-id")).toBe("frame");
		// Last, so it is over the drawing.
		expect(hitRect?.parentElement?.lastElementChild).toBe(hitRect);
		expect(
			container.querySelectorAll('[data-canvas-export="exclude"]'),
		).toHaveLength(1);
	});

	it("draws the frame alone outside a canvas, with no reader to map the document", () => {
		const container = renderEmbeddedCanvas(null);

		expect(drawingOf(container)).toBeNull();
		expect(container.querySelector('[data-kind="object"]')).not.toBeNull();
	});
});
