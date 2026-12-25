import type { Page } from "@playwright/test";

import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";
import {
	paragraphsDoc,
	readParagraphTexts,
	singleRectDoc,
} from "../support/canvasDocs";
import {
	expect,
	expectFileOnDisplay,
	expectNoViewerError,
	fileStateNotice,
	SAVE_FAILED_PREFIX,
	test,
	WARNING_NOTICE_SELECTOR,
} from "../support/fixtures";
import { installNoticeLog, readNoticeLog } from "../support/noticeLog";
import { ImeDriver, pageText, putCaret } from "../support/pageEditing";

/** Between two letters, well inside the debounce a letter puts off (500 ms) */
const LETTER_GAP_MS = 120;

/** The longest a letter waits for the file while others follow (3 s), with room */
const SAVED_WITHIN_MS = 4_000;

/**
 * Types without a pause for a while.
 *
 * @param durationMs How long; the letters are `x`
 * @returns How many letters were typed
 */
async function typeFor(page: Page, durationMs: number): Promise<number> {
	const until = Date.now() + durationMs;
	let letterCount = 0;
	while (Date.now() < until) {
		await page.keyboard.press("x");
		letterCount += 1;
		await page.waitForTimeout(LETTER_GAP_MS);
	}
	return letterCount;
}

test("keeps every letter typed while the AI rewrites another paragraph", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("mine ", "theirs"),
	);
	await openInViewer(filePath);
	await putCaret(page, 0);

	const typing = typeFor(page, 3_000);
	for (let round = 1; round <= 4; round += 1) {
		await page.waitForTimeout(500);
		const edited = await mcp.callTool("set_texts", {
			path: filePath,
			entries: [{ id: "p2", text: `theirs ${round}` }],
		});
		expect(edited.isError).toBe(false);
	}
	const letterCount = await typing;

	const texts = [`mine ${"x".repeat(letterCount)}`, "theirs 4"];
	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)))
		.toEqual(texts);
	await expect(pageText(page).locator("> *")).toHaveText(texts);
	await expectNoViewerError(page);
});

test("keeps the text of a paragraph joined onto one the AI rewrites right after", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("first", "second", "third"),
	);
	await openInViewer(filePath);
	await putCaret(page, 1, "start");
	await page.keyboard.press("Backspace");
	await expect(pageText(page).locator("> *")).toHaveText([
		"firstsecond",
		"third",
	]);

	await mcp.callTool("set_texts", {
		path: filePath,
		entries: [{ id: "p1", text: "rewritten" }],
	});

	await expect(pageText(page).locator("> *")).toHaveText([
		"rewritten",
		"second",
		"third",
	]);
	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)))
		.toEqual(["rewritten", "second", "third"]);
});

test("saves within seconds of typing that does not stop", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("start "),
	);
	await openInViewer(filePath);
	await putCaret(page, 0);

	let isTyping = true;
	const typing = typeFor(page, SAVED_WITHIN_MS + 1_000).finally(() => {
		isTyping = false;
	});
	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)), {
			timeout: SAVED_WITHIN_MS,
		})
		.not.toEqual(["start "]);
	expect(isTyping).toBe(true);

	const letterCount = await typing;
	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)))
		.toEqual([`start ${"x".repeat(letterCount)}`]);
	await expectNoViewerError(page);
});

test("does not send a write a letter while the host does not answer", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("start "),
	);
	await openInViewer(filePath);
	let isWriteCutOff = true;
	let writeCount = 0;
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT" && isWriteCutOff) {
				writeCount += 1;
				await route.abort();
				return;
			}
			await route.continue();
		},
	);
	await putCaret(page, 0);
	const firstLetterCount = await typeFor(page, 3_500);
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

	// Past the longest wait, counted from the first letter that is still owed
	writeCount = 0;
	const secondLetterCount = await typeFor(page, 3_000);
	expect(secondLetterCount).toBeGreaterThan(12);
	expect(writeCount).toBeLessThanOrEqual(4);

	isWriteCutOff = false;
	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)), {
			timeout: 15_000,
		})
		.toEqual([`start ${"x".repeat(firstLetterCount + secondLetterCount)}`]);
	await expectNoViewerError(page);
});

test("writes what was typed, the word being composed included, before another file opens", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("start "),
	);
	const otherPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await installNoticeLog(page, WARNING_NOTICE_SELECTOR);
	await openInViewer(filePath);
	await putCaret(page, 0);
	await page.keyboard.type("typed ");
	const ime = await ImeDriver.create(page);
	await ime.compose("かな");
	await expect(pageText(page)).toContainText("start typed かな");

	await mcp.callTool("open_canvas", { path: otherPath });
	await expectFileOnDisplay(page, "b.jis.json");

	expect(readParagraphTexts(await workspace.readDoc(filePath))).toEqual([
		"start typed かな",
	]);
	expect(await readNoticeLog(page)).toEqual([]);
});

test("does not report a word as lost that was confirmed after the file moved on", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("start ", "theirs"),
	);
	const otherPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await installNoticeLog(page, WARNING_NOTICE_SELECTOR);
	await openInViewer(filePath);
	await putCaret(page, 0);
	const ime = await ImeDriver.create(page);
	await ime.compose("かな");

	await mcp.callTool("set_texts", {
		path: filePath,
		entries: [{ id: "p2", text: "theirs again" }],
	});
	// Past the file watch and the frame, which the page holds until the word ends
	await page.waitForTimeout(1_000);
	await expect(pageText(page)).toContainText("start かな");
	await ime.confirm("仮名");
	await expect(pageText(page).locator("> *")).toHaveText([
		"start 仮名",
		"theirs again",
	]);
	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)))
		.toEqual(["start 仮名", "theirs again"]);

	await mcp.callTool("open_canvas", { path: otherPath });
	await expectFileOnDisplay(page, "b.jis.json");
	expect(await readNoticeLog(page)).toEqual([]);
});

test("writes the word being composed as the page turns view-only", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"notes.jis.json",
		paragraphsDoc("start "),
	);
	await openInViewer(filePath);
	await putCaret(page, 0);
	const ime = await ImeDriver.create(page);
	await ime.compose("かな");
	await expect(pageText(page)).toContainText("start かな");

	await mcp.callTool("open_canvas", { path: filePath, viewOnly: true });
	await expect(page.locator(".viewer-view-only-bar")).toContainText("閲覧専用");

	await expect
		.poll(async () => readParagraphTexts(await workspace.readDoc(filePath)))
		.toEqual(["start かな"]);
	await expectNoViewerError(page);
});
