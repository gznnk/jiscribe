import { writeFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";
import { WARNING_KEPT_MS } from "../../src/viewer/canvasFailure";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	canvasFailureBar,
	expect,
	fileStateNotice,
	LOST_EDITS_NOTICE_DURATION_MS,
	SAVE_FAILED_PREFIX,
	selectObject,
	test,
} from "../support/fixtures";

/** What the canvas is made to throw */
const THROWN_MESSAGE = "no SVG element can be made";

/** The first line of the bar (formatCanvasFailure in src/viewer/canvasFailure.ts) */
const FAILURE_LINE = `キャンバスの描画に失敗しました: ${THROWN_MESSAGE}`;

/** The line for an edit to a.jis.json that went nowhere as the page left it */
const LOST_EDIT_LINE =
	"a.jis.json: 別のファイルに切り替わったため、直前の変更は保存されませんでした";

/**
 * Makes the canvas throw as it draws the next notice that carries an icon, which is
 * every one but an info. A shape would not do: the canvas catches what drawing one
 * throws, and draws the rest.
 */
async function breakNextNotice(page: Page): Promise<void> {
	await page.evaluate((thrownMessage) => {
		Document.prototype.createElementNS = () => {
			throw new Error(thrownMessage);
		};
	}, THROWN_MESSAGE);
}

/** Cuts every write off on its way to the host */
async function cutOffWrites(page: Page): Promise<void> {
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT") {
				await route.abort();
				return;
			}
			await route.continue();
		},
	);
}

// The notices are drawn by the canvas, so they go down with it. A warning said as a
// document is drawn is not on screen for a moment when that is what the canvas throws
// on, and the edit it names would be lost without a word.

test("keeps a warning at hand for as long as the canvas shows one", () => {
	expect(WARNING_KEPT_MS).toBeGreaterThanOrEqual(LOST_EDITS_NOTICE_DURATION_MS);
});

test("names the edit lost to the very document the canvas threw on", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	await cutOffWrites(page);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	// Up before the canvas is broken, so that the next one drawn is the lost edit's
	await expect(fileStateNotice(page)).toHaveCount(1);
	await breakNextNotice(page);
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);

	await expect(canvasFailureBar(page)).toHaveText(
		`${FAILURE_LINE}\n${LOST_EDIT_LINE}`,
	);
});

test("goes on saying what is wrong once the canvas has thrown", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	await cutOffWrites(page);

	// Thrown on by the notice of the failed write, which the bar then says instead
	await selectObject(canvas, SINGLE_RECT.id);
	await breakNextNotice(page);
	await canvas.nudge("right", { large: true });
	await expect(canvasFailureBar(page)).toHaveText(
		new RegExp(`^${FAILURE_LINE}\n${SAVE_FAILED_PREFIX}。[^\n]*$`),
	);

	// The file of the failed write is left, and the edit with it: a warning that has
	// no canvas to go on its own from
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	await expect(canvasFailureBar(page)).toHaveText(
		`${FAILURE_LINE}\n${LOST_EDIT_LINE}`,
	);
	// A save with nothing owed is answered with an info, which is not worth a line
	await page.keyboard.press("Control+s");
	await page.waitForTimeout(LOST_EDITS_NOTICE_DURATION_MS + 1_000);
	await expect(canvasFailureBar(page)).toHaveText(
		`${FAILURE_LINE}\n${LOST_EDIT_LINE}`,
	);

	await writeFile(secondPath, "{ not json", "utf8");
	await expect(canvasFailureBar(page)).toContainText("ファイルが壊れています");
	await expect(canvasFailureBar(page)).toContainText(FAILURE_LINE);
	await expect(canvasFailureBar(page)).toContainText(LOST_EDIT_LINE);
});
