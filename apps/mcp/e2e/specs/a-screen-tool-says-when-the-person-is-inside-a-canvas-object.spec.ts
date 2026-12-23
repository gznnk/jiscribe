import { type CanvasDriver, selectors } from "@jiscribe/canvas/testing";
import type { Page } from "@playwright/test";

import type { CanvasFileContent } from "../../src/__tests__/tempCanvasWorkspace";
import { SINGLE_RECT } from "../support/canvasDocs";
import { countMarkerPixels, MARKER_FILL } from "../support/capturedPng";
import {
	expect,
	expectNoViewerError,
	objectCenter,
	test,
} from "../support/fixtures";

// While a person edits the document of a canvas object in place, that document is
// what the page has on its canvas, and the outer one is only drawn around it. A
// screen tool then answers about the nested document and says so, and refuses an
// object of the outer one, which it cannot reach.

const FRAME_ID = "sub";
const INNER_ID = "inner";

/** Where the tool moves the outer rectangle while the person is inside the frame */
const TOOL_POSITION = { x: 60, y: 420 } as const;

/** An outer rectangle, and right of it a canvas object holding a marker-red one. */
const docWithCanvasObject = (): CanvasFileContent => ({
	version: 1,
	root: [
		{ type: "rect", ...SINGLE_RECT, text: "hello" },
		{
			type: "canvas",
			id: FRAME_ID,
			x: 320,
			y: 40,
			width: 400,
			height: 240,
			doc: {
				version: 1,
				background: "#e8f0ff",
				root: [
					{
						type: "rect",
						id: INNER_ID,
						x: 0,
						y: 0,
						width: 200,
						height: 120,
						fill: MARKER_FILL,
					},
				],
			},
		},
	],
});

/** The outer document, drawn around the one being edited only while inside. */
const outerDocument = (page: Page) => page.locator(selectors.outerDocument);

const enterCanvasObject = async (
	page: Page,
	canvas: CanvasDriver,
): Promise<void> => {
	await canvas.doubleClickAt(await objectCenter(canvas, INNER_ID));
	await expect(outerDocument(page)).toHaveCount(1);
};

const leaveCanvasObject = async (page: Page): Promise<void> => {
	await page.locator(selectors.toolbarCommand("leaveCanvas")).click();
	await expect(outerDocument(page)).toHaveCount(0);
};

test("names the canvas object in the status, the capture and a refusal, and stops once they leave", async ({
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
	await enterCanvasObject(page, canvas);

	const insideNote = `inside canvas "${FRAME_ID}"`;
	const status = await mcp.callTool("get_interaction_status", {});
	expect(status.text).toContain(insideNote);

	const captured = await mcp.callTool("capture_canvas", {});
	expect(captured.text).toContain(insideNote);
	expect(await countMarkerPixels(page, captured)).toBeGreaterThan(0);

	const outerMeasured = await mcp.callTool("measure_visual_bounds", {
		ids: [SINGLE_RECT.id],
	});
	expect(outerMeasured.text).toContain("error:");
	expect(outerMeasured.text).toContain(`"${SINGLE_RECT.id}"`);
	expect(outerMeasured.text).toContain(insideNote);
	const innerMeasured = await mcp.callTool("measure_visual_bounds", {
		ids: [INNER_ID],
	});
	expect(innerMeasured.text).not.toContain("error:");
	expect(innerMeasured.text).toContain(insideNote);

	await leaveCanvasObject(page);

	for (const [toolName, args] of [
		["get_interaction_status", {}],
		["capture_canvas", {}],
		["measure_visual_bounds", { ids: [SINGLE_RECT.id] }],
	] as const) {
		const answered = await mcp.callTool(toolName, args);
		expect(answered.text, toolName).not.toContain("error:");
		expect(answered.text, toolName).not.toContain("inside canvas");
	}
	await expectNoViewerError(page);
});

test("leaves the person inside when a tool moves an outer object", async ({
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
	await enterCanvasObject(page, canvas);
	const outerRect = outerDocument(page).locator(
		`[data-id="${SINGLE_RECT.id}"]`,
	);
	const topBefore = (await outerRect.first().boundingBox())?.y ?? NaN;

	const moved = await mcp.callTool("set_positions", {
		path: filePath,
		entries: [{ id: SINGLE_RECT.id, ...TOOL_POSITION }],
	});
	expect(moved.text).not.toContain("error:");

	// The page has taken the write in: the outer rectangle is drawn where it went
	await expect
		.poll(async () => (await outerRect.first().boundingBox())?.y ?? NaN)
		.toBeGreaterThan(topBefore + 100);
	const status = await mcp.callTool("get_interaction_status", {});
	expect(status.text).toContain(`inside canvas "${FRAME_ID}"`);
	await expect(outerDocument(page)).toHaveCount(1);

	const [outerRectInFile] = (await workspace.readDoc(filePath)).root;
	expect(outerRectInFile).toMatchObject({
		id: SINGLE_RECT.id,
		...TOOL_POSITION,
	});
	await expectNoViewerError(page);
});
