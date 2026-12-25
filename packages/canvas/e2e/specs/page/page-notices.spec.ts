import type * as CanvasModule from "@jiscribe/canvas";
import type { Locator, Page } from "@playwright/test";

import { buildLongPageText } from "./buildPageText";
import { pageScroller, pageText } from "./pageDriver";
import { expect, test } from "../../fixtures";
import { openHarness } from "../../support/openHarness";
import { selectors } from "../../support/selectors";

/**
 * The host's notices over a page of text: where they are, and that the reader goes on
 * reading beside them. What a notice does by itself is `specs/ui/notices.spec.ts`.
 */

type HarnessWindow = { __canvasHandle: CanvasModule.CanvasHandle };

const NOTICE = {
	id: "unreadable-content",
	message: "Part of this file will be lost when it is saved.",
	lifetime: "untilDismissed",
} satisfies CanvasModule.CanvasNotice;

const openPageWithNotice = async (
	page: Page,
	details?: string[],
): Promise<Locator> => {
	await openHarness(page, { docText: buildLongPageText() });
	await page.evaluate(
		(notice) => {
			(window as unknown as HarnessWindow).__canvasHandle.notices.show(notice);
		},
		{ ...NOTICE, details },
	);
	return page.locator(selectors.notice({ id: NOTICE.id }));
};

const readScrollTop = (locator: Locator) =>
	locator.evaluate((element) => element.scrollTop);

test.describe("page: the notices over it", () => {
	test("stay at the bottom centre while the page scrolls under them", async ({
		page,
	}) => {
		const notice = await openPageWithNotice(page);
		// Smaller than the window, which the stack would else be laid out against too.
		const frameElement = page.locator('[data-canvas-screen="page"]');
		await frameElement.evaluate((element) => {
			element.style.width = "700px";
			element.style.height = "500px";
		});
		const frame = (await frameElement.boundingBox())!;
		// Until it has slid in.
		await notice.evaluate((element) =>
			Promise.all(element.getAnimations().map(({ finished }) => finished)),
		);
		const box = (await notice.boundingBox())!;
		expect(box.x + box.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0);
		expect(frame.y + frame.height - (box.y + box.height)).toBeCloseTo(24, 0);

		// Over its text, which lets the pointer through to the page.
		await page.mouse.move(box.x + 60, box.y + box.height / 2);
		await page.mouse.wheel(0, 300);
		await expect
			.poll(() => readScrollTop(pageScroller(page)))
			.toBeGreaterThan(0);
		expect(await notice.boundingBox()).toEqual(box);
	});

	test("scroll their long details, not the page, and let them be copied", async ({
		page,
	}) => {
		const notice = await openPageWithNotice(
			page,
			Array.from({ length: 60 }, (_, index) => `root[${index}]: unknown key`),
		);
		await notice.locator(selectors.noticeDetailsToggle).click();
		const details = notice.locator(selectors.noticeDetails);
		await details.hover();
		await page.mouse.wheel(0, 9999);
		await expect.poll(() => readScrollTop(details)).toBeGreaterThan(200);
		await expect(details.getByText("root[59]: unknown key")).toBeInViewport();

		await details.getByText("root[59]: unknown key").click({ clickCount: 3 });
		await page.keyboard.press("Control+c");
		await expect
			.poll(async () =>
				(await page.evaluate(() => navigator.clipboard.readText())).trim(),
			)
			.toBe("root[59]: unknown key");
		expect(await readScrollTop(pageScroller(page))).toBe(0);
	});

	test("give the keyboard back to the page once closed", async ({ page }) => {
		const notice = await openPageWithNotice(page);
		await notice.locator(selectors.noticeClose).focus();
		await page.keyboard.press("Enter");
		await expect(notice).toHaveCount(0);

		await expect(pageText(page)).toBeFocused();
		await page.keyboard.press("PageDown");
		await expect
			.poll(() => readScrollTop(pageScroller(page)))
			.toBeGreaterThan(0);
	});
});
