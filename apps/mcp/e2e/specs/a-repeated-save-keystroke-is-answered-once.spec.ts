import { singleRectDoc } from "../support/canvasDocs";
import { expect, test } from "../support/fixtures";

/** What Ctrl+S is answered with (AUTO_SAVE_NOTICE in src/viewer/App.tsx) */
const AUTO_SAVE_NOTICE = "変更は自動で保存されます";

/** Long enough for a keystroke with nothing to write to be answered */
const PAST_ANSWER_MS = 300;

test("Ctrl+S pressed again says the same thing over rather than stacking it", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	await page.keyboard.press("Control+s");
	await expect(page.getByRole("status")).toHaveText(AUTO_SAVE_NOTICE);
	await page.keyboard.press("Control+s");
	await page.waitForTimeout(PAST_ANSWER_MS);

	// Read once rather than retried: stacked, the first would go on its own after 2 s
	expect(await page.getByRole("status").count()).toBe(1);
});
