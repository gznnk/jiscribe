import { readFile } from "node:fs/promises";

import { type CanvasDriver, selectors } from "@jiscribe/canvas/testing";
import type { Page } from "@playwright/test";

import type { CanvasFileContent } from "../../src/__tests__/tempCanvasWorkspace";
import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";
import { SINGLE_RECT } from "../support/canvasDocs";
import { countMarkerPixels, MARKER_FILL } from "../support/capturedPng";
import {
	expect,
	expectNoViewerError,
	objectCenter,
	test,
} from "../support/fixtures";

// A canvas object the person opened is the canvas on the page until they go back,
// the main one staying mounted under it. A screen tool then answers about its
// document and says so, a write leaves it open, and a write inside it is merged with
// the person's unsaved edit there object by object.

const CANVAS_ID = "sub";
const DRAGGED_ID = "inner-dragged";
const TOOL_MOVED_ID = "inner-tool-moved";

/** Where the tool moves whichever rectangle it moves */
const TOOL_POSITION = { x: 60, y: 420 } as const;

const innerRect = (id: string, x: number) => ({
	type: "rect",
	id,
	x,
	y: 0,
	width: 200,
	height: 120,
	fill: MARKER_FILL,
});

/** A main rectangle, and right of it a canvas object holding two marker-red ones. */
const docWithCanvasObject = (): CanvasFileContent => ({
	version: 1,
	root: [
		{ type: "rect", ...SINGLE_RECT, text: "hello" },
		{
			type: "canvas",
			id: CANVAS_ID,
			x: 320,
			y: 40,
			width: 400,
			height: 240,
			doc: {
				version: 1,
				background: "#e8f0ff",
				root: [innerRect(DRAGGED_ID, 0), innerRect(TOOL_MOVED_ID, 300)],
			},
		},
	],
});

const openedScreen = (page: Page) =>
	page.locator('[data-canvas-screen="opened"]');

const openCanvasObject = async (
	page: Page,
	canvas: CanvasDriver,
): Promise<void> => {
	const center = canvas.toScreen({ x: 520, y: 160 });
	await page.mouse.dblclick(center.x, center.y);
	await expect(openedScreen(page)).toHaveCount(1);
};

test("names the opened canvas in the status, the capture and a refusal, and stops once they go back", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		docWithCanvasObject(),
	);
	await openInViewer(filePath);
	await openCanvasObject(page, canvas);

	const openNote = `has canvas "${CANVAS_ID}" open`;
	const status = await mcp.callTool("get_interaction_status", {});
	expect(status.text).toContain(openNote);

	const captured = await mcp.callTool("capture_canvas", {});
	expect(captured.text).toContain(openNote);
	// The two rectangles in their own coordinates, the margin around them
	expect(captured.text).toContain("532 x 152 px");
	expect(await countMarkerPixels(page, captured)).toBeGreaterThan(0);

	const mainMeasured = await mcp.callTool("measure_visual_bounds", {
		ids: [SINGLE_RECT.id],
	});
	expect(mainMeasured.text).toContain("error:");
	expect(mainMeasured.text).toContain(`"${SINGLE_RECT.id}"`);
	expect(mainMeasured.text).toContain(openNote);
	const innerMeasured = await mcp.callTool("measure_visual_bounds", {
		ids: [DRAGGED_ID],
	});
	expect(innerMeasured.text).not.toContain("error:");
	expect(innerMeasured.text).toContain(openNote);

	const outputPath = filePath.replace("drawing.jis.json", "opened.svg");
	const exported = await mcp.callTool("export_image", { output: outputPath });
	expect(exported.text).toContain(`the whole drawing\nThe user ${openNote}`);
	const exportedSvg = await readFile(outputPath, "utf8");
	expect(exportedSvg).toContain(`data-id="${DRAGGED_ID}"`);
	expect(exportedSvg).not.toContain(`data-id="${SINGLE_RECT.id}"`);

	await page.locator(selectors.toolbarCommand("closeCanvas")).last().click();
	await expect(openedScreen(page)).toHaveCount(0);

	for (const [toolName, args] of [
		["get_interaction_status", {}],
		["capture_canvas", {}],
		["measure_visual_bounds", { ids: [SINGLE_RECT.id] }],
	] as const) {
		const answered = await mcp.callTool(toolName, args);
		expect(answered.text, toolName).not.toContain("error:");
		expect(answered.text, toolName).not.toContain(openNote);
	}
	await expectNoViewerError(page);
});

test("keeps the canvas open and the person's unsaved drag in it while a tool moves another object in it", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		docWithCanvasObject(),
	);
	await openInViewer(filePath);
	await openCanvasObject(page, canvas);

	// The page's writes are held, so that the tool's write meets an unsaved drag
	// whatever the timing
	let releaseWrites = (): void => {};
	const released = new Promise<void>((resolve) => {
		releaseWrites = resolve;
	});
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT") {
				await released;
			}
			await route.continue();
		},
	);
	const from = await objectCenter(canvas, DRAGGED_ID);
	await canvas.drag(from, { x: from.x, y: from.y + 100 });
	for (const id of [TOOL_MOVED_ID, SINGLE_RECT.id]) {
		const moved = await mcp.callTool("set_positions", {
			path: filePath,
			entries: [{ id, ...TOOL_POSITION }],
		});
		expect(moved.text).not.toContain("error:");
	}
	releaseWrites();

	await expect
		.poll(
			async () => {
				const [mainRect, embeddedCanvas] = (await workspace.readDoc(filePath))
					.root;
				const [dragged, toolMoved] = (embeddedCanvas?.doc as CanvasFileContent)
					.root;
				return {
					main: { x: mainRect?.x, y: mainRect?.y },
					isDragged: Number(dragged?.y) > 50,
					toolMoved: { x: toolMoved?.x, y: toolMoved?.y },
				};
			},
			{ message: "the file holds the drag and both of the tool's moves" },
		)
		.toEqual({
			main: TOOL_POSITION,
			isDragged: true,
			toolMoved: TOOL_POSITION,
		});
	await expect(openedScreen(page)).toHaveCount(1);
	await expectNoViewerError(page);
});
