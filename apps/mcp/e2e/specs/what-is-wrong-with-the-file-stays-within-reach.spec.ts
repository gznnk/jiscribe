import { writeFile } from "node:fs/promises";

import { selectors } from "@jiscribe/canvas/testing";

import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	canvasFailureBar,
	expect,
	expectNoViewerError,
	fileStateNotice,
	selectObject,
	test,
} from "../support/fixtures";

/**
 * The starts of what the viewer says of a write that did not land and of a file that
 * cannot be parsed (src/viewer/useDocSync.ts)
 */
const SAVE_FAILED_PREFIX = "保存に失敗しました";
const BROKEN_FILE_PREFIX = "ファイルが壊れています";

test("lists what the parser found under the notice of a broken file", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	await writeFile(
		filePath,
		JSON.stringify({ version: 1, root: [{ type: "rect", id: "r1" }] }),
		"utf8",
	);
	const notice = fileStateNotice(page);
	await expect(notice.locator(selectors.noticeMessage)).toHaveText(
		new RegExp(`^${BROKEN_FILE_PREFIX}`),
	);
	await expect(notice.locator(selectors.noticeDetails)).toHaveCount(0);
	// The bar in place of the canvas is for a canvas that has thrown alone
	await expect(canvasFailureBar(page)).toHaveCount(0);

	await notice.locator(selectors.noticeDetailsToggle).click();
	await expect(notice.locator(selectors.noticeDetails)).toContainText(
		"root[0]",
	);
});

// Each kind of state has an id of its own: under a single one, the canvas would keep
// minimized whatever came after the failed save the person put away.
test("shows a file that broke after the person minimized a failed save", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);
	let isWriteCutOff = true;
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT" && isWriteCutOff) {
				await route.abort();
				return;
			}
			await route.continue();
		},
	);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	const notice = fileStateNotice(page);
	await expect(notice).toContainText(SAVE_FAILED_PREFIX);
	await notice.locator(selectors.noticeClose).click();
	await expect(notice).toHaveCount(0);
	await expect(page.locator(selectors.minimizedNotices)).toHaveCount(1);

	await writeFile(filePath, "{ not json", "utf8");
	await expect(notice).toHaveCount(1);
	await expect(notice).toContainText(BROKEN_FILE_PREFIX);
	// The failed save is not what is wrong any more, so its mark is gone
	await expect(page.locator(selectors.minimizedNotices)).toHaveCount(0);

	isWriteCutOff = false;
	await writeFile(filePath, JSON.stringify(singleRectDoc()), "utf8");
	await expectNoViewerError(page);
});
