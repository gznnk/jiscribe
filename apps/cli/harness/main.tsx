import { Canvas, lightCanvasTheme } from "@jiscribe/canvas";
import type {
	StencilBarOptions,
	CanvasConfig,
	CanvasDoc,
	CanvasHandle,
} from "@jiscribe/canvas";
import { mountSettledDoc } from "@jiscribe/doc-tools/render-settle";
import { standardPlugins } from "@jiscribe/standard-shapes";
import { createRoot } from "react-dom/client";

import "@jiscribe/canvas/fonts.css";
import "katex/dist/katex.min.css";

import { collectUndecodableImageSources } from "./collectUndecodableImageSources";
import type {
	HarnessRenderRequest,
	HarnessRenderResult,
	JiscribeHarness,
} from "./harnessBridge";
import { HARNESS_GLOBAL } from "./harnessBridge";
import { resolveHarnessImage } from "./resolveHarnessImage";

// Module scope, so re-rendering never hands Canvas a new config object. The set is
// the one @jiscribe/doc-tools validates with, so a document the CLI accepts is a
// document this page can draw in full.
const initialConfig: CanvasConfig = { plugins: standardPlugins };

// The page is photographed, not used: nothing is drawn from it.
const stencilBar: StencilBarOptions = { show: false };

const EMPTY_DOC: CanvasDoc = { version: 1, root: [] };

const container = document.getElementById("root");
if (!container) {
	throw new Error("harness page has no #root");
}
const root = createRoot(container);

/** Bumped per mount and used as the Canvas key, so each render starts from a fresh canvas. */
let generation = 0;

/**
 * Every `src` the latest mount's resolver handed bytes for. Made afresh per
 * mount, so a late arrival for an earlier mount lands in that mount's own set.
 */
let resolvedSourcesOfLatestMount = new Set<string>();

/**
 * Mounts the document and resolves once the canvas has handed back its handle.
 * The `key` forces a remount rather than an update: a render is a one-shot
 * snapshot, and a fresh canvas cannot carry over a camera or a selection from
 * whatever was drawn before it.
 */
const mountDoc = (doc: CanvasDoc): Promise<CanvasHandle> => {
	generation += 1;
	const resolvedSources = new Set<string>();
	resolvedSourcesOfLatestMount = resolvedSources;
	const resolveImage = async (src: string): Promise<Blob> => {
		const blob = await resolveHarnessImage(src);
		resolvedSources.add(src);
		return blob;
	};
	return new Promise<CanvasHandle>((resolve) => {
		root.render(
			<Canvas
				key={generation}
				doc={doc}
				initialConfig={initialConfig}
				theme={lightCanvasTheme}
				stencilBar={stencilBar}
				resolveImage={resolveImage}
				autoFocus={false}
				ref={(handle: CanvasHandle | null) => {
					if (handle) {
						resolve(handle);
					}
				}}
			/>,
		);
	});
};

const blobToBase64 = async (blob: Blob): Promise<string> => {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let binary = "";
	// Chunked, because spreading a multi-megabyte array into String.fromCharCode
	// overflows the argument list.
	const CHUNK = 0x8000;
	for (let offset = 0; offset < bytes.length; offset += CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
	}
	return btoa(binary);
};

const render = async (
	request: HarnessRenderRequest,
): Promise<HarnessRenderResult> => {
	// The second mount is the one photographed, so it is its images that are
	// either in the snapshot or missing from it.
	const { handle, unsettledImageCount } = await mountSettledDoc(
		() => mountDoc(request.doc),
		document,
	);
	// The hit rect beside a placeholder is what carries the shape's id; the
	// group marking the failure carries none.
	const failedImageObjectIds = Array.from(
		document.querySelectorAll('g[data-image-status="error"] > [data-id]'),
		(element) => element.getAttribute("data-id") ?? "",
	);
	const undecodableImageSources = collectUndecodableImageSources(
		request.doc,
		failedImageObjectIds,
		resolvedSourcesOfLatestMount,
	);

	const exportOptions = {
		region: request.region,
		margin: request.margin,
		includeSource: request.includeSource,
		transparentBackground: request.transparentBackground,
	};

	if (request.format === "svg") {
		const svg = await handle.export.toSvgString(exportOptions);
		if (svg === null) {
			throw new Error("canvas produced no SVG");
		}
		return {
			format: "svg",
			svg,
			unsettledImageCount,
			undecodableImageSources,
		};
	}

	const capture = await handle.export.capturePng({
		...exportOptions,
		scale: request.scale,
	});
	if (capture === null) {
		throw new Error("canvas produced no PNG");
	}
	return {
		format: "png",
		base64: await blobToBase64(capture.blob),
		pixelWidth: capture.pixelWidth,
		pixelHeight: capture.pixelHeight,
		region: capture.region,
		unsettledImageCount,
		undecodableImageSources,
	};
};

const harness: JiscribeHarness = { render };
(window as unknown as Record<string, unknown>)[HARNESS_GLOBAL] = harness;

// An empty canvas is mounted up front so the page is ready the moment it loads,
// and so a first render is not also the first time React and emotion run.
void mountDoc(EMPTY_DOC);
