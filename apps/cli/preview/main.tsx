// The preview page: the Canvas and the standard shape set, mounted over the
// document the `preview` command wrote into the HTML around this script.
//
// A sibling of harness/main.tsx and deliberately not the same page — the harness
// exists to be photographed once and exposes a render function to the Node side,
// while this one is what a person opens, so it mounts on load and then keeps out
// of the way.

import { Canvas, darkCanvasTheme } from "@jiscribe/canvas";
import type { StencilBarOptions, CanvasConfig } from "@jiscribe/canvas";
import { isPageDocument } from "@jiscribe/doc";
import {
	standardStencilBarPresetIds,
	standardPlugins,
	standardStencilLibrarySections,
	standardToolbarSections,
} from "@jiscribe/standard-shapes";
import { createRoot } from "react-dom/client";

import "katex/dist/katex.min.css";

import type { PreviewPayload } from "./previewBridge";
import { PREVIEW_FONT_FAMILIES, PREVIEW_GLOBAL } from "./previewBridge";

// Module scope, so a re-render never hands Canvas a new config object. No
// `viewport`: setting one would suppress the document's own `view.open` framing,
// and the document knows better than this page does where it wants to be looked at.
const initialConfig: CanvasConfig = { plugins: standardPlugins };

const stencilBar: StencilBarOptions = {
	presetIds: standardStencilBarPresetIds,
};

const payload = (
	window as unknown as Record<string, PreviewPayload | undefined>
)[PREVIEW_GLOBAL];

// The ground under the canvas, taken from the theme it is drawn with rather than
// written into the page, so the two cannot drift. Only ever seen while the fonts
// are being fetched, which is exactly when a white page would be jarring.
document.documentElement.style.background = darkCanvasTheme.tokens.canvasBg;

/**
 * Waits for the shipped faces, in both weights and with text that pulls the JP
 * subsets in.
 *
 * Faces are fetched per unicode-range as text needs them, so a page that has
 * drawn nothing has nothing pending and `document.fonts.ready` resolves at once.
 * Asking for the specimen explicitly is what makes the browser fetch them, and
 * mounting after that is what keeps every content-derived box measured against
 * the face the document names rather than the fallback.
 */
const loadFonts = async (): Promise<void> => {
	// Latin, JP kana and a han character, so the ranges a mixed document draws
	// from are all requested.
	const SPECIMEN = "Ag あ漢";
	await Promise.all(
		PREVIEW_FONT_FAMILIES.flatMap((family) => [
			document.fonts.load(`400 16px "${family}"`, SPECIMEN),
			document.fonts.load(`700 16px "${family}"`, SPECIMEN),
		]),
	);
};

/**
 * Hands the canvas an image the page carries, for its `resolveImage`.
 *
 * The table was filled when the file was written, so a `src` missing from it is
 * one the command could not read — and there is nowhere else to look, the page
 * being the whole of what was handed over. Looked up as an own property: a `src`
 * of "constructor" would otherwise find Object.prototype's and be handed to
 * fetch as an image.
 */
const resolvePreviewImage = async (
	images: Readonly<Record<string, string>>,
	src: string,
): Promise<Blob> => {
	if (!Object.hasOwn(images, src)) {
		throw new Error(`this preview carries no image for "${src}"`);
	}
	const dataUri = images[src];
	const response = await fetch(dataUri);
	return await response.blob();
};

const mount = async (): Promise<void> => {
	const container = document.getElementById("preview-root");
	if (!container) {
		throw new Error("preview page has no #preview-root");
	}
	if (payload === undefined) {
		throw new Error(`preview page carries no window.${PREVIEW_GLOBAL}`);
	}
	// A face that cannot be fetched — an offline machine, a blocked host — is not
	// worth an empty page: the stacks all end in a generic keyword, so the drawing
	// still happens, on the fallback face and with the boxes it measures.
	await loadFonts().catch(() => undefined);
	createRoot(container).render(
		<Canvas
			doc={payload.doc}
			// This page saves nothing, so whatever is written in a page document would be
			// lost with the tab.
			viewOnly={isPageDocument(payload.doc)}
			initialConfig={initialConfig}
			resolveImage={(src: string) => resolvePreviewImage(payload.images, src)}
			toolbar={{ sections: standardToolbarSections }}
			stencilBar={stencilBar}
			stencilLibrary={{ sections: standardStencilLibrarySections }}
		/>,
	);
};

void mount();
