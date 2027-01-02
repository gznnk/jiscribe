import type * as CanvasModule from "@jiscribe/canvas";
import type { Locator, Page } from "@playwright/test";

import { TIMED_NOTICE_DURATIONS_MS } from "../../../src/controllers/notices/timedNoticeDurations";
import { expect, test } from "../../fixtures";
import { selectors } from "../../support/selectors";

/**
 * The notices over the bottom centre of the canvas (`CanvasHandle.notices`): the
 * three ways one goes away, and that they stay out of the user's way meanwhile —
 * the pointer passes through them, and neither the text being edited nor the
 * selection is lost to a press on them. How the state moves is noticesReducer's
 * unit test; the layout, the focus and the real clipboard are only here.
 */

type HarnessWindow = { __canvasHandle: CanvasModule.CanvasHandle };

const showNotice = (page: Page, notice: CanvasModule.CanvasNotice) =>
	page.evaluate((shown) => {
		(window as unknown as HarnessWindow).__canvasHandle.notices.show(shown);
	}, notice);

const clearNotice = (page: Page, id: string) =>
	page.evaluate((clearedId) => {
		(window as unknown as HarnessWindow).__canvasHandle.notices.clear(
			clearedId,
		);
	}, id);

const boxOf = async (locator: Locator) => {
	const box = await locator.boundingBox();
	if (box === null) {
		throw new Error("the element is not drawn");
	}
	return box;
};

/** Whether the canvas root, which the shortcuts are heard on, holds the focus. */
const isCanvasRootFocused = (page: Page) =>
	page.evaluate(
		(canvasArea) =>
			document.activeElement !== document.body &&
			document.activeElement?.querySelector(canvasArea) !== null,
		selectors.canvasArea,
	);

const ONGOING = {
	id: "save-failed",
	message: "Changes are not being saved.",
	lifetime: "untilCleared",
} satisfies CanvasModule.CanvasNotice;

const PREVENTABLE = {
	id: "unreadable-content",
	message: "Part of this file will be lost when it is saved.",
	lifetime: "untilDismissed",
} satisfies CanvasModule.CanvasNotice;

const RECT = { from: { x: 300, y: 200 }, to: { x: 500, y: 320 } };
const RECT_CENTER = { x: 400, y: 260 };

test.describe("how a notice goes away", () => {
	test("a timed one on its own, a warning later than an info", async ({
		canvas,
	}) => {
		const { page } = canvas;
		// A host may well name a notice by its text, so an id can hold anything.
		const infoId = 'Synced with "C:\\a.jis"\nfrom\r\fdisk';
		const infoMessage = "Synced with a.jis\nfrom disk";
		await showNotice(page, {
			id: infoId,
			message: infoMessage,
			lifetime: "timed",
			severity: "info",
		});
		await showNotice(page, {
			id: "lost",
			message: "Your edits were not saved.",
			lifetime: "timed",
			severity: "warning",
		});
		const info = page.locator(
			selectors.notice({ source: "host", id: infoId, role: "status" }),
		);
		const warning = page.locator(
			selectors.notice({ lifetime: "timed", role: "alert" }),
		);
		await expect(info).toBeVisible();
		// As it is laid out: a line break the styling collapsed reads as a space.
		expect(await info.locator(selectors.noticeMessage).innerText()).toBe(
			infoMessage,
		);
		await expect(warning).toBeVisible();
		await expect(warning.locator(selectors.noticeClose)).toHaveCount(0);

		await expect(info).toHaveCount(0, {
			timeout: TIMED_NOTICE_DURATIONS_MS.info + 2_000,
		});
		await expect(warning).toBeVisible();
		await expect(warning).toHaveCount(0, {
			timeout: TIMED_NOTICE_DURATIONS_MS.warning + 2_000,
		});
	});

	test("an untilDismissed one once closed, until the host clears the id", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await showNotice(page, PREVENTABLE);
		const notice = page.locator(selectors.notice({ id: PREVENTABLE.id }));
		await notice.locator(selectors.noticeClose).click();
		await expect(notice).toHaveCount(0);
		await expect(page.locator(selectors.minimizedNotices)).toHaveCount(0);

		// Shown again beside another notice, so that its staying away is seen after
		// the canvas has drawn what it was told.
		await showNotice(page, { ...PREVENTABLE, message: "Reworded." });
		await showNotice(page, ONGOING);
		await expect(
			page.locator(selectors.notice({ id: ONGOING.id })),
		).toBeVisible();
		await expect(notice).toHaveCount(0);

		await clearNotice(page, PREVENTABLE.id);
		await showNotice(page, PREVENTABLE);
		await expect(notice).toBeVisible();
	});

	test("an untilCleared one only by the host, minimized to a mark until then", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await showNotice(page, ONGOING);
		await showNotice(page, { ...ONGOING, id: "file-broken" });
		const notices = page.locator(
			selectors.notice({ lifetime: "untilCleared" }),
		);
		const mark = page.locator(selectors.minimizedNotices);
		await expect(notices).toHaveCount(2);

		await notices.first().locator(selectors.noticeClose).click();
		await expect(notices).toHaveCount(1);
		await notices.first().locator(selectors.noticeClose).click();
		await expect(notices).toHaveCount(0);
		await expect(mark).toHaveCount(1);
		await expect(mark).toHaveAttribute(
			"aria-label",
			"Show minimized notices (2)",
		);

		await showNotice(page, { ...ONGOING, message: "Reworded." });
		await mark.click();
		await expect(mark).toHaveCount(0);
		await expect(notices).toHaveCount(2);
		await expect(
			page
				.locator(selectors.notice({ id: ONGOING.id }))
				.locator(selectors.noticeMessage),
		).toHaveText("Reworded.");

		await clearNotice(page, ONGOING.id);
		await clearNotice(page, "file-broken");
		await expect(notices).toHaveCount(0);
	});

	test("the canvas's own warning, shown when a copy cannot be written out", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await page.evaluate(() => {
			navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
		});
		await canvas.copy();

		const notice = page.locator(
			selectors.notice({ source: "engine", lifetime: "timed", role: "alert" }),
		);
		await expect(notice.locator(selectors.noticeMessage)).toHaveText(
			/Failed to write to the clipboard/,
		);
		await expect(notice).toHaveCount(0, {
			timeout: TIMED_NOTICE_DURATIONS_MS.warning + 2_000,
		});
	});
});

test.describe("where the notices are", () => {
	test("stacked at the bottom centre of the canvas area, what goes away soonest on top", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await showNotice(page, {
			id: "timed",
			message: "Not saved.",
			lifetime: "timed",
			severity: "warning",
		});
		await showNotice(page, PREVENTABLE);
		await showNotice(page, ONGOING);
		await showNotice(page, { ...ONGOING, id: "minimized" });
		await page
			.locator(selectors.notice({ id: "minimized" }))
			.locator(selectors.noticeClose)
			.click();

		const mark = page.locator(selectors.minimizedNotices);
		const expectCentred = async () => {
			const area = await boxOf(page.locator(selectors.canvasArea));
			const boxesFromTop = [
				await boxOf(page.locator(selectors.notice({ id: "timed" }))),
				await boxOf(page.locator(selectors.notice({ id: PREVENTABLE.id }))),
				await boxOf(page.locator(selectors.notice({ id: ONGOING.id }))),
				await boxOf(mark),
			];
			for (const [index, box] of boxesFromTop.entries()) {
				expect(box.x + box.width / 2).toBeCloseTo(area.x + area.width / 2, 0);
				const below = boxesFromTop[index + 1];
				if (below !== undefined) {
					expect(box.y + box.height).toBeLessThan(below.y);
				}
			}
			const lowest = boxesFromTop[boxesFromTop.length - 1];
			expect(area.y + area.height - (lowest.y + lowest.height)).toBeCloseTo(
				24,
				0,
			);
			return area;
		};

		const collapsedArea = await expectCentred();
		await canvas.openStencilLibrary();
		const expandedArea = await expectCentred();
		expect(expandedArea.x).toBeGreaterThan(collapsedArea.x);
	});

	test("within a canvas area narrower than a notice", async ({ canvas }) => {
		const { page } = canvas;
		await showNotice(page, ONGOING);
		const notice = page.locator(selectors.notice({ id: ONGOING.id }));
		expect((await boxOf(notice)).width).toBe(480);

		await page.setViewportSize({ width: 360, height: 640 });
		await expect.poll(async () => (await boxOf(notice)).width).toBe(360 - 32);
	});

	test("over the drawing, not in the image exported from it", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await showNotice(page, ONGOING);
		await expect(
			page.locator(selectors.notice({ id: ONGOING.id })),
		).toBeVisible();

		expect(await canvas.exportedSvgText()).not.toContain(ONGOING.message);
	});

	test("without sliding in where the user asked for less motion", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const readAnimationNames = () =>
			page
				.locator(selectors.notice())
				.evaluateAll((notices) =>
					notices.map((notice) => getComputedStyle(notice).animationName),
				);
		await showNotice(page, ONGOING);
		await showNotice(page, {
			id: "timed",
			message: "Synced.",
			lifetime: "timed",
			severity: "warning",
		});
		const names = await readAnimationNames();
		expect(names).toHaveLength(2);
		expect(names).not.toContain("none");

		await page.emulateMedia({ reducedMotion: "reduce" });
		expect(await readAnimationNames()).toEqual(["none", "none"]);
	});

	test("over a canvas that is view only, and in preview", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.goto("?viewOnly");
		await showNotice(page, ONGOING);
		await expect(
			page.locator(selectors.notice({ id: ONGOING.id })),
		).toBeVisible();

		await canvas.goto();
		await showNotice(page, ONGOING);
		await canvas.enterPreview();
		await expect(
			page.locator(selectors.notice({ id: ONGOING.id })),
		).toBeVisible();
	});
});

test.describe("working on past a notice", () => {
	test("drags a shape through its text", async ({ canvas }) => {
		const { page } = canvas;
		await showNotice(page, ONGOING);
		const messageBox = await boxOf(page.locator(selectors.noticeMessage));
		const pressPoint = canvas.toContent({
			x: messageBox.x + 40,
			y: messageBox.y + messageBox.height / 2,
		});
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: pressPoint.x - 60, y: pressPoint.y - 60 },
			{ x: pressPoint.x + 60, y: pressPoint.y + 30 },
		);
		const readY = async () => {
			const corners = await canvas.drawnCorners(id);
			return Math.min(...corners.map((corner) => corner.y));
		};
		const startY = await readY();

		await canvas.drag(pressPoint, { x: pressPoint.x, y: pressPoint.y - 200 });
		await expect.poll(readY).toBeLessThan(startY - 150);
	});

	test("goes on typing after its × or its details button is pressed", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await showNotice(page, { ...ONGOING, details: ["root[0]: unknown key"] });
		const notice = page.locator(selectors.notice({ id: ONGOING.id }));
		await canvas.typeTextAt(RECT_CENTER, "ab");

		await notice.locator(selectors.noticeDetailsToggle).click();
		await expect(notice.locator(selectors.noticeDetails)).toBeVisible();
		await page.keyboard.type("cd");
		await notice.locator(selectors.noticeClose).click();
		await expect(notice).toHaveCount(0);
		await page.keyboard.type("ef");

		expect(await canvas.textEditorText()).toBe("abcdef");
	});

	test("goes back to the text being edited when the details close", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await showNotice(page, { ...ONGOING, details: ["root[0]: unknown key"] });
		const notice = page.locator(selectors.notice({ id: ONGOING.id }));
		await notice.locator(selectors.noticeDetailsToggle).click();
		await canvas.typeTextAt(RECT_CENTER, "ab");

		const details = notice.locator(selectors.noticeDetails);
		await details.click();
		await expect(details).toBeFocused();
		// Not typed into the text, and not the canvas's to delete the shape with.
		await page.keyboard.press("Delete");
		await notice.locator(selectors.noticeDetailsToggle).click();
		await expect(details).toHaveCount(0);
		await expect.poll(() => canvas.isTextEditorFocused()).toBe(true);
		await page.keyboard.type("cd");

		expect(await canvas.textEditorText()).toBe("abcd");
		expect(await canvas.captureObjects()).toHaveLength(1);
	});

	test("copies the text selected in the details, the shape still selected", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const id = await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await showNotice(page, {
			...ONGOING,
			details: ["root[0].colour: unknown key", "root[1]: unknown type"],
		});
		const notice = page.locator(selectors.notice({ id: ONGOING.id }));
		await notice.locator(selectors.noticeDetailsToggle).click();
		// Pressing the button left the focus on the canvas, where the shortcuts are.
		expect(await isCanvasRootFocused(page)).toBe(true);

		const firstLine = notice.getByText("root[0].colour: unknown key");
		await firstLine.click({ clickCount: 3 });
		await page.keyboard.press("ControlOrMeta+c");
		await expect
			.poll(async () =>
				(await page.evaluate(() => navigator.clipboard.readText())).trim(),
			)
			.toBe("root[0].colour: unknown key");
		expect(await canvas.selectedObjectIds()).toEqual([id]);

		// A press back on the canvas takes the keyboard back to it.
		await canvas.selectAt(RECT_CENTER);
		await page.keyboard.press("Delete");
		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(0);
	});

	test("scrolls long details, not the canvas under them", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await showNotice(page, {
			...ONGOING,
			details: Array.from({ length: 150 }, (_, index) => `line ${index + 1}`),
		});
		const notice = page.locator(selectors.notice({ id: ONGOING.id }));
		await notice.locator(selectors.noticeDetailsToggle).click();
		const details = notice.locator(selectors.noticeDetails);
		const detailsBox = await boxOf(details);
		expect(detailsBox.height).toBe(160);
		await expect(details.getByText("50 more")).toHaveCount(1);
		const viewBox = await canvas.readViewBox();

		await page.mouse.move(
			detailsBox.x + detailsBox.width / 2,
			detailsBox.y + detailsBox.height / 2,
		);
		await page.mouse.wheel(0, 200);
		await expect
			.poll(() => details.evaluate((element) => element.scrollTop))
			.toBeGreaterThan(0);
		expect(await canvas.readViewBox()).toEqual(viewBox);
	});

	test("presses its focused button with Enter, then gives the keyboard back", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.drawShape("Rectangle", RECT.from, RECT.to);
		await showNotice(page, PREVENTABLE);
		const notice = page.locator(selectors.notice({ id: PREVENTABLE.id }));
		await notice.locator(selectors.noticeClose).focus();

		await page.keyboard.press("Enter");
		await expect(notice).toHaveCount(0);
		await expect(page.locator(selectors.textEditor)).toHaveCount(0);

		await expect.poll(() => isCanvasRootFocused(page)).toBe(true);
		await page.keyboard.press("Enter");
		await canvas.waitForTextEditor();
	});
});
