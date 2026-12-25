import { access, readFile, rm } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectFileOnDisplay,
	fileStateNotice,
	lossyContentNotice,
	test,
} from "../support/fixtures";

/**
 * A file with a key the page does not know, on one line. The page leaves the key out
 * of the document it draws and writes a document over many lines, so a write of
 * either would show
 */
const UNEDITED_TEXT = JSON.stringify({
	version: 1,
	root: [{ type: "rect", ...SINGLE_RECT, text: "hello", zzUnknown: 1 }],
});

/** Long enough for a write the page has decided on to have gone out */
const PAST_WRITE_MS = 500;

/** Counts the writes the page sends from here on */
const countWrites = (page: Page): (() => number) => {
	let writeCount = 0;
	page.on("request", (request) => {
		if (
			request.method() === "PUT" &&
			new URL(request.url()).pathname === FILE_API_PATHNAME
		) {
			writeCount += 1;
		}
	});
	return () => writeCount;
};

// A regression for a file being rewritten without anyone having edited it. The page
// compared what it would write with the file's text and wrote on any difference, and
// a file holding something it could not read always differs — so Ctrl+S, opening
// another file or closing the window was enough to lose it.

test("Ctrl+S writes nothing", async ({ page, workspace, openInViewer }) => {
	const filePath = await workspace.writeText("a.jis.json", UNEDITED_TEXT);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	const readWriteCount = countWrites(page);

	await page.keyboard.press("Control+s");
	// Said once the save has settled
	await expect(page.getByRole("status")).toHaveText("変更は自動で保存されます");

	expect(readWriteCount()).toBe(0);
	expect(await readFile(filePath, "utf8")).toBe(UNEDITED_TEXT);
});

test("opening another file writes nothing to the one before", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeText("a.jis.json", UNEDITED_TEXT);
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	const readWriteCount = countWrites(page);

	// Answered after the page has written out what it holds
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	await expectFileOnDisplay(page, "b.jis.json");

	expect(readWriteCount()).toBe(0);
	expect(await readFile(firstPath, "utf8")).toBe(UNEDITED_TEXT);
});

test("opening another file does not bring back the one before, deleted meanwhile", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeText("a.jis.json", UNEDITED_TEXT);
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	await rm(firstPath);
	await expect(fileStateNotice(page)).toContainText("a.jis.json");

	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	await expectFileOnDisplay(page, "b.jis.json");

	await expect(access(firstPath)).rejects.toThrow("ENOENT");
});

test("close_canvas writes nothing", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeText("a.jis.json", UNEDITED_TEXT);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	const readWriteCount = countWrites(page);

	// The page writes out what it holds before it tries to close, and the answer comes
	// after that
	await mcp.callTool("close_canvas", {});

	expect(readWriteCount()).toBe(0);
	expect(await readFile(filePath, "utf8")).toBe(UNEDITED_TEXT);
});

test("closing the tab writes nothing", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeText("a.jis.json", UNEDITED_TEXT);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	const readWriteCount = countWrites(page);

	// Fired by hand: page.close() skips beforeunload, and asked not to it takes the
	// page away before a write could be seen
	await page.evaluate(() => {
		window.dispatchEvent(new Event("beforeunload"));
	});
	await page.waitForTimeout(PAST_WRITE_MS);

	expect(readWriteCount()).toBe(0);
	expect(await readFile(filePath, "utf8")).toBe(UNEDITED_TEXT);
});
