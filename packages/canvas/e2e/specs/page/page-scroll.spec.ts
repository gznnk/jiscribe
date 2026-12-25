import type { Page } from "@playwright/test";

import { buildLongPageText } from "./buildPageText";
import type { CanvasHandle } from "../../../src";
import { expect, test } from "../../fixtures";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/**
 * How a page moves in its frame: by the browser's own keys, by the host through the
 * handle, and to where the host has it stand at first.
 */

/** The global mountPluginHarness publishes the default page's handle on. */
type HarnessWindow = { __canvasHandle?: CanvasHandle | null };

const scrollerOf = (page: Page) =>
	page.getByRole("region", { name: "Document" });

const readScrollTop = (page: Page) =>
	scrollerOf(page).evaluate((scroller) => scroller.scrollTop);

const readMaxScrollTop = (page: Page) =>
	scrollerOf(page).evaluate(
		(scroller) => scroller.scrollHeight - scroller.clientHeight,
	);

/**
 * Presses a key that scrolls the page and waits for the scroll to be over: Chromium
 * drops a key pressed in the last instants of the scroll before it.
 */
const pressScrollKey = async (page: Page, key: string): Promise<void> => {
	const scroller = await scrollerOf(page).elementHandle();
	const scrollEnd = await scroller!.evaluateHandle((element) => ({
		over: new Promise((resolve) => {
			element.addEventListener("scrollend", resolve, { once: true });
		}),
	}));
	await page.keyboard.press(key);
	await scrollEnd.evaluate(async ({ over }) => {
		await over;
	});
};

/** How far the text ends above the bottom of the frame, scrolled all the way down. */
const readRoomBelowText = (page: Page) =>
	scrollerOf(page).evaluate((scroller) => {
		const lastBlock = [
			...scroller.querySelectorAll("[data-paragraph-kind]"),
		].at(-1)!;
		return (
			(scroller.getBoundingClientRect().bottom -
				lastBlock.getBoundingClientRect().bottom) /
			scroller.clientHeight
		);
	});

test.describe("page: scrolling", () => {
	test("follows the browser's keys from the start, with nothing clicked", async ({
		page,
	}) => {
		await openHarness(page, { docText: buildLongPageText() });
		await expect(scrollerOf(page)).toBeFocused();

		await pressScrollKey(page, "ArrowDown");
		expect(await readScrollTop(page)).toBeGreaterThan(0);
		await pressScrollKey(page, "PageDown");
		expect(await readScrollTop(page)).toBeGreaterThan(500);
		await pressScrollKey(page, "End");
		expect(await readScrollTop(page)).toBeCloseTo(
			await readMaxScrollTop(page),
			0,
		);
		expect(await readRoomBelowText(page)).toBeCloseTo(0.4, 1);
		await pressScrollKey(page, "Home");
		expect(await readScrollTop(page)).toBe(0);
	});

	test("scrolls for the host, which hears of it, and maps points to the page", async ({
		page,
	}) => {
		await openHarness(page, { docText: buildLongPageText() });
		const { camera, worldPoint, roundTrip } = await page.evaluate(() => {
			const { viewport } = (window as unknown as HarnessWindow).__canvasHandle!;
			viewport.setViewport({ minX: 50, minY: 300, zoom: 2 });
			const { minX, minY, zoom } = viewport.getViewport();
			const { left, top } = document
				.querySelector("[data-paragraph-kind]")!
				.getBoundingClientRect();
			const clientPoint = { x: left, y: top };
			const pointOnPage = viewport.toWorld(clientPoint)!;
			const backOnScreen = viewport.toClient(pointOnPage)!;
			return {
				camera: { minX, minY, zoom },
				worldPoint: pointOnPage,
				roundTrip: [backOnScreen.x - left, backOnScreen.y - top],
			};
		});
		expect(camera).toEqual({ minX: 0, minY: 300, zoom: 1 });
		expect(await readScrollTop(page)).toBe(300);
		// The first paragraph: under the top margin and the space above itself.
		expect(worldPoint.y).toBe(72 + 10);
		expect(roundTrip).toEqual([0, 0]);
		await expect
			.poll(async () => (await readHarnessReports(page)).viewports)
			.toEqual([{ minX: 0, minY: 300, zoom: 1 }]);
	});

	test("stands at first where initialConfig says, which the host is not told", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildLongPageText(),
			initialConfig: { viewport: { minX: 0, minY: 240, zoom: 1 } },
		});
		expect(await readScrollTop(page)).toBe(240);
		expect((await readHarnessReports(page)).viewports).toEqual([]);
	});
});
