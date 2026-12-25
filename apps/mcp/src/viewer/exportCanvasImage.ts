// Draws the canvas on screen to the image export_image writes to a file. The
// picture is for a person, not the AI, so unlike capture_canvas it is drawn at
// the scale asked for and comes back as bytes for the host to write.

import {
	appendOpenCanvasNote,
	findOtherDocumentIdRefusal,
	findOnScreenDoc,
	formatNumber,
	formatRect,
	quoteIds,
	readOpenCanvasId,
	type AiHandleControl,
} from "@jiscribe/ai-tools/client";
import type {
	CanvasExportHandle,
	CanvasExportRegion,
	CanvasPngCapture,
} from "@jiscribe/canvas";
import {
	isPageDocument,
	PAGE_PICTURE_REFUSAL,
	type CanvasDoc,
} from "@jiscribe/doc";

import { toExportOutcome } from "./exportedImageOutcome";
import type { ViewerOpOutcome } from "./useCanvasHostSocket";
import {
	MAX_EXPORT_PIXEL_SIZE,
	type ExportImageOp,
} from "../shared/canvasHostProtocol";

const NOT_READY_TEXT = "the canvas is not ready to be exported yet";

/** The region to export and how the result names it; or why there is nothing to export */
type ExportPlan =
	| { ok: true; region: CanvasExportRegion; subject: string }
	| { ok: false; text: string };

const planExport = (
	op: ExportImageOp,
	handleControl: AiHandleControl,
	onScreenDoc: CanvasDoc | null,
): ExportPlan => {
	if (op.ids === undefined) {
		// An empty "content" export falls back to the viewport, which is not a
		// drawing anyone asked for. With no document to read the ids from (the canvas
		// has yet to take in a write that removed the canvas object the user has open),
		// whatever it still draws is exported
		if (
			onScreenDoc !== null &&
			handleControl.measureVisualBounds(
				onScreenDoc.root.map(({ id }) => id),
			) === null
		) {
			return {
				ok: false,
				text: "nothing is drawn yet, so there is nothing to export",
			};
		}
		return { ok: true, region: "content", subject: "the whole drawing" };
	}
	// The canvas rejects ids that draw nothing; caught here first so the answer
	// says so rather than passing on the canvas's own error
	if (handleControl.measureVisualBounds(op.ids) === null) {
		return {
			ok: false,
			text: `nothing to export at ${quoteIds(op.ids)}: none of those ids is on the canvas, or none of them draws anything`,
		};
	}
	return {
		ok: true,
		region:
			op.isolate === true ? { ids: op.ids, isolate: true } : { ids: op.ids },
		subject: quoteIds(op.ids),
	};
};

/** Says how large the PNG came out and what part of the world it covers */
const describePngExport = (
	{ region, pixelWidth, pixelHeight }: CanvasPngCapture,
	subject: string,
	scale: number,
): string => {
	const sentences = [
		`${formatNumber(pixelWidth)} x ${formatNumber(pixelHeight)} px (scale ${formatNumber(scale)}) of ${subject}, covering world rect ${formatRect(region)}`,
	];
	if (Math.max(region.width, region.height) * scale > MAX_EXPORT_PIXEL_SIZE) {
		sentences.push(
			`scaled down from scale ${formatNumber(scale)} to fit the ${MAX_EXPORT_PIXEL_SIZE} px cap on the long edge`,
		);
	}
	return sentences.join("; ");
};

/** Draws what the operation names; nothing is awaited before the export API is called. */
const exportOnScreen = async (
	op: ExportImageOp,
	exportHandle: CanvasExportHandle,
	handleControl: AiHandleControl,
	onScreenDoc: CanvasDoc | null,
): Promise<ViewerOpOutcome> => {
	const plan = planExport(op, handleControl, onScreenDoc);
	if (!plan.ok) {
		return plan;
	}
	if (op.format === "svg") {
		const svgText = await exportHandle.toSvgString({
			document: "open",
			region: plan.region,
			includeSource: false,
		});
		if (svgText === null) {
			return { ok: false, text: NOT_READY_TEXT };
		}
		return toExportOutcome(
			new TextEncoder().encode(svgText),
			plan.subject,
			"name fewer ids",
		);
	}
	const capture = await exportHandle.capturePng({
		document: "open",
		region: plan.region,
		scale: op.scale,
		maxPixelSize: MAX_EXPORT_PIXEL_SIZE,
		includeSource: false,
	});
	if (capture === null) {
		return { ok: false, text: NOT_READY_TEXT };
	}
	return toExportOutcome(
		new Uint8Array(await capture.blob.arrayBuffer()),
		describePngExport(capture, plan.subject, op.scale),
		"lower scale, or name fewer ids",
	);
};

/**
 * Draws the canvas on screen to export_image's PNG or SVG, without the `.jis`
 * source embedded. While the user has a canvas object open the image is of its
 * document alone, and the text says so.
 *
 * @param op What to export: the format, the scale for a PNG, and the ids (none
 *   takes the whole drawing) with or without isolate
 * @param exportHandle The canvas's export API; null while no canvas is mounted
 * @param handleControl The way in to the canvas on screen, read to check that
 *   there is something to draw before drawing it
 * @param drawnDoc The whole document handed to the canvas: the top-level ids of
 *   the one of its documents on screen decide whether the whole drawing draws
 *   anything, and an id held in another is refused (findOtherDocumentIdRefusal)
 * @returns On success the bytes as base64 and a text naming what was drawn, for a
 *   PNG with its pixel size and the world rect it covers; otherwise the reason. A
 *   page document is refused first, there being no canvas to open that would export
 *   it
 */
export const exportCanvasImage = async (
	op: ExportImageOp,
	exportHandle: CanvasExportHandle | null,
	handleControl: AiHandleControl,
	drawnDoc: CanvasDoc,
): Promise<ViewerOpOutcome> => {
	if (isPageDocument(drawnDoc)) {
		return { ok: false, text: PAGE_PICTURE_REFUSAL };
	}
	if (exportHandle === null || !handleControl.isAvailable()) {
		return {
			ok: false,
			text: "no canvas is on screen right now, so there is nothing to export",
		};
	}
	const openCanvasId = readOpenCanvasId(handleControl);
	const otherDocumentRefusal = findOtherDocumentIdRefusal(
		op.ids ?? [],
		drawnDoc,
		openCanvasId,
	);
	if (otherDocumentRefusal !== null) {
		return { ok: false, text: otherDocumentRefusal.text };
	}
	return appendOpenCanvasNote(
		await exportOnScreen(
			op,
			exportHandle,
			handleControl,
			findOnScreenDoc(drawnDoc, openCanvasId),
		),
		openCanvasId,
	);
};
