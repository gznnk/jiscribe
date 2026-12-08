import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The automatic layout commands from the properties sidebar's Tidy up section, the
 * one place a person reaches them: the context menu leaves them out.
 */

/** Empty canvas, clear of the three shapes. */
const BACKGROUND = { x: 300, y: 600 };

/** Three rectangles in a row, joined left → middle → right; returns their ids. */
async function drawJoinedRow(canvas: CanvasDriver): Promise<string[]> {
	const ids: string[] = [];
	for (const left of [200, 450, 700]) {
		ids.push(
			await canvas.drawShape(
				"Rectangle",
				{ x: left, y: 200 },
				{ x: left + 120, y: 260 },
			),
		);
		await canvas.deselect();
	}
	for (const [sourceCenterX, targetCenterX] of [
		[260, 510],
		[510, 760],
	]) {
		await canvas.selectAt({ x: sourceCenterX, y: 230 });
		await canvas.createConnector("rightCenter", { x: targetCenterX, y: 230 });
		await canvas.deselect();
	}
	return ids;
}

/**
 * A sidebar section as a whole, heading and rows: the accordion directly holding
 * its toggle (propertyPanelSection matches the heading button alone).
 */
const sectionSelectorOf = (sectionId: string): string =>
	`${selectors.propertyPanel} div:has(> [data-action="toggle:${sectionId}"])`;

async function topOf(canvas: CanvasDriver, id: string): Promise<number> {
	const box = await canvas.objectById(id).boundingBox();
	if (!box) {
		throw new Error(`cannot get the position of the shape ${id}`);
	}
	return box.y;
}

test.describe("automatic layout", () => {
	test("stacks a joined row in flow order from the Tidy up section with nothing selected", async ({
		canvas,
	}) => {
		const [left, middle, right] = await drawJoinedRow(canvas);

		await canvas.openPropertyPanel();
		await canvas.page.click(
			selectors.propertyPanelCommand("layoutTopToBottom"),
		);

		await expect
			.poll(
				async () => (await topOf(canvas, middle)) - (await topOf(canvas, left)),
			)
			.toBeGreaterThan(0);
		expect(await topOf(canvas, right)).toBeGreaterThan(
			await topOf(canvas, middle),
		);
	});

	test("offers both directions in the Tidy up section, with nothing selected and for a selection", async ({
		canvas,
	}) => {
		await drawJoinedRow(canvas);
		const commandIds = ["layoutTopToBottom", "layoutLeftToRight"];
		const buttons = commandIds.map((commandId) =>
			canvas.page.locator(selectors.propertyPanelCommand(commandId)),
		);
		/** The buttons found inside one section, by the section's id. */
		const buttonsIn = (sectionId: string) =>
			commandIds.map((commandId) =>
				canvas.page.locator(
					`${sectionSelectorOf(sectionId)} [data-action="command:${commandId}"]`,
				),
			);
		/** The section ids of the sidebar, top to bottom. */
		const readSectionIds = () =>
			canvas.page
				.locator(`${selectors.propertyPanel} [data-action^="toggle:"]`)
				.evaluateAll((headers) =>
					headers.map((header) =>
						(header.getAttribute("data-action") ?? "").replace(/^toggle:/u, ""),
					),
				);

		// Nothing selected: the Canvas section, then Tidy up holding the buttons.
		await canvas.openPropertyPanel();
		await expect(
			canvas.page.locator(selectors.propertyPanelSection("canvas")),
		).toBeVisible();
		for (const button of buttonsIn("tidy-up")) {
			await expect(button).toBeEnabled();
		}
		for (const button of buttonsIn("canvas")) {
			await expect(button).toHaveCount(0);
		}
		await expect.poll(readSectionIds).toEqual(["canvas", "tidy-up"]);
		// Each button draws its arrow as an icon of one shared size, clear of its text,
		// rather than carrying an arrow character the font sizes per glyph.
		const looks = await Promise.all(
			buttons.map((button) =>
				button.evaluate((element) => {
					const icons = element.querySelectorAll("svg");
					const iconBox = icons[0]?.getBoundingClientRect();
					const textBox = element
						.querySelector("span > span")
						?.getBoundingClientRect();
					return {
						iconCount: icons.length,
						iconSize: iconBox ? [iconBox.width, iconBox.height] : null,
						gap: iconBox && textBox ? textBox.left - iconBox.right : null,
						text: element.textContent ?? "",
					};
				}),
			),
		);
		for (const look of looks) {
			expect(look.iconCount).toBe(1);
			expect(look.gap).toBeGreaterThan(0);
			expect(look.text).not.toMatch(/[↓→←↑]/u);
		}
		expect(looks[0].iconSize).toEqual(looks[1].iconSize);

		await canvas.selectAll();
		await expect(
			canvas.page.locator(selectors.propertyPanelSection("arrange")),
		).toBeVisible();
		await expect(
			canvas.page.locator(selectors.propertyPanelSection("canvas")),
		).toHaveCount(0);
		for (const button of buttonsIn("tidy-up")) {
			await expect(button).toBeEnabled();
		}
		for (const button of buttonsIn("arrange")) {
			await expect(button).toHaveCount(0);
		}
		// A multi-selection gets no Meta section, so Tidy up comes last.
		await expect
			.poll(async () => (await readSectionIds()).slice(-2))
			.toEqual(["arrange", "tidy-up"]);
	});

	test("leaves auto layout and redrawing the lines out of the context menu", async ({
		canvas,
	}) => {
		await drawJoinedRow(canvas);

		await canvas.openContextMenu(BACKGROUND);
		await expect(
			canvas.page.locator(selectors.contextMenuCommand("selectAll")),
		).toBeVisible();
		for (const commandId of [
			"layoutTopToBottom",
			"layoutLeftToRight",
			"routeConnectors",
		]) {
			await expect(
				canvas.page.locator(selectors.contextMenuCommand(commandId)),
			).toHaveCount(0);
		}
	});
});
