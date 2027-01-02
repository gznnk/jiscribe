// Draws a document into the image a document tool writes it back as (a .jis.png /
// .jis.svg), on a canvas of its own off the screen. Only the drawer window is
// asked to; the canvas on screen, the document on display and its saving are not
// touched.
//
// The mount-and-settle sequence and its image deadline are the CLI render
// harness's too (@jiscribe/doc-tools/render-settle), so both draw one picture.

import { Canvas, lightCanvasTheme } from "@jiscribe/canvas";
import type {
	CanvasConfig,
	CanvasDoc,
	CanvasHandle,
	StencilBarOptions,
} from "@jiscribe/canvas";
import {
	IMAGE_SETTLE_DEADLINE_MS,
	mountSettledDoc,
} from "@jiscribe/doc-tools/render-settle";
import { createRoot, type Root } from "react-dom/client";

import { CanvasErrorBoundary } from "./CanvasErrorBoundary";
import { canvasParser, plugins } from "./canvasPlugins";
import { toExportOutcome } from "./exportedImageOutcome";
import { createDrawGrantImageResolver } from "./resolveDocImage";
import type { ViewerOpOutcome } from "./useCanvasHostSocket";
import type { DrawDocOp } from "../shared/canvasHostProtocol";

// Module scope, so a re-render never hands Canvas a new config object
const initialConfig: CanvasConfig = { plugins };

// The drawing is photographed, not used
const stencilBar: StencilBarOptions = { show: false };

/**
 * Bumped per mount and used as the Canvas key, so each mount starts from a fresh
 * canvas that carries no camera or selection over
 */
let mountGeneration = 0;

/**
 * Mounts the document afresh and resolves with the canvas's handle, or rejects
 * with the message of what the canvas threw while rendering.
 */
const mountDoc = (
	root: Root,
	doc: CanvasDoc,
	resolveImage: (src: string) => Promise<Blob>,
	renderFailure: Promise<never>,
	reportRenderError: (message: string) => void,
): Promise<CanvasHandle> => {
	mountGeneration += 1;
	const generation = mountGeneration;
	const mounted = new Promise<CanvasHandle>((resolve) => {
		root.render(
			<CanvasErrorBoundary onError={reportRenderError}>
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
				/>
			</CanvasErrorBoundary>,
		);
	});
	// A canvas that throws never hands its handle over, which would leave the
	// draw to the host's timeout
	return Promise.race([mounted, renderFailure]);
};

/**
 * The sentence the answer carries when image shapes were drawn as placeholders,
 * which the document tool adds to its reply; "" when every one was drawn.
 */
const describePlaceholders = (placeholderCount: number): string =>
	placeholderCount === 0
		? ""
		: `${placeholderCount} image shape(s) were drawn into the image as placeholders: the file was missing, unreadable, not an image, outside the image's directory, or not loaded within ${IMAGE_SETTLE_DEADLINE_MS / 1000} s`;

/**
 * Draws a document to a PNG or SVG with the document embedded, on a canvas off
 * the screen that is taken down again before this settles.
 *
 * @param op The document as text, how to frame and paint it, the format, and
 *   the grant its image files are read through
 * @returns On success the bytes as base64 and as text the placeholder sentence
 *   (empty when there is none); otherwise why there is no image: a document
 *   that does not parse, a canvas that threw, or an image too large to hand back
 */
export const drawDocOffScreen = async (
	op: DrawDocOp,
): Promise<ViewerOpOutcome> => {
	const parsed = canvasParser.parse(op.docText);
	if (parsed.kind !== "ok") {
		return {
			ok: false,
			text: "the drawer could not parse the document it was asked to draw",
		};
	}
	const container = document.createElement("div");
	Object.assign(container.style, {
		position: "fixed",
		left: "-20000px",
		top: "0",
		width: "1280px",
		height: "800px",
	});
	document.body.append(container);
	const root = createRoot(container);
	let reportRenderError: (message: string) => void = () => {};
	const renderFailure = new Promise<never>((_resolve, reject) => {
		reportRenderError = (message) => {
			reject(new Error(message));
		};
	});
	// Settled only by a throw, which may come after the draw has moved on
	renderFailure.catch(() => {});
	const resolveImage = createDrawGrantImageResolver(op.imageGrant);
	try {
		// Only this draw's container is looked in for images: the canvas on screen
		// and the other draws in the air have images of their own
		const { handle } = await Promise.race([
			mountSettledDoc(
				() =>
					mountDoc(
						root,
						parsed.doc,
						resolveImage,
						renderFailure,
						reportRenderError,
					),
				container,
			),
			renderFailure,
		]);
		// The second mount is the one photographed, so it is its images that are
		// in the picture or stand in it as placeholders
		const placeholderCount = container.querySelectorAll(
			'[data-image-status]:not([data-image-status="ready"])',
		).length;
		const text = describePlaceholders(placeholderCount);
		const exportOptions = {
			region: "content" as const,
			margin: op.margin,
			transparentBackground: op.transparentBackground,
			includeSource: true,
		};
		const tooLargeHint =
			"the document is too large to be kept in this image; keep it in a .jis.json instead";
		if (op.format === "svg") {
			const svgText = await handle.export.toSvgString(exportOptions);
			if (svgText === null) {
				return { ok: false, text: "the drawer's canvas produced no SVG" };
			}
			return toExportOutcome(
				new TextEncoder().encode(svgText),
				text,
				tooLargeHint,
			);
		}
		const capture = await handle.export.capturePng({
			...exportOptions,
			scale: op.scale,
		});
		if (capture === null) {
			return { ok: false, text: "the drawer's canvas produced no PNG" };
		}
		return toExportOutcome(
			new Uint8Array(await capture.blob.arrayBuffer()),
			text,
			tooLargeHint,
		);
	} catch (error) {
		return {
			ok: false,
			text: `the drawer failed to draw the document: ${error instanceof Error ? error.message : String(error)}`,
		};
	} finally {
		root.unmount();
		container.remove();
	}
};
