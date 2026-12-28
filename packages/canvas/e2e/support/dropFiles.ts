import type { Page } from "@playwright/test";

/**
 * Drops files on disk at a point of the page, as a file manager does: they reach
 * the page as references to the disk, which a File made up in the page is not.
 * Playwright drives no drag from outside the browser, so the events are the
 * page's own, and the browser's default for a drop nobody takes does not run.
 *
 * @param page - Gains a hidden file input for the time of the call
 * @param filePaths - Absolute paths; their extensions decide the types the browser gives
 * @param point - Where to drop, in page coordinates; the topmost element there is the target
 * @returns Whether the page took the drag, both over the point and as it dropped (prevented the default of `dragover` and `drop`); the browser opens the files itself unless both are taken
 */
export const dropFiles = async (
	page: Page,
	filePaths: string[],
	point: { x: number; y: number },
): Promise<boolean> => {
	await page.evaluate(() => {
		const input = document.createElement("input");
		input.type = "file";
		input.multiple = true;
		input.id = "dropped-files";
		input.style.display = "none";
		document.body.append(input);
	});
	await page.locator("#dropped-files").setInputFiles(filePaths);
	return page.evaluate(
		({ x, y, fileCount }) => {
			const input = document.querySelector<HTMLInputElement>("#dropped-files")!;
			const files = Array.from(input.files ?? []);
			input.remove();
			if (files.length !== fileCount) {
				// Chromium leaves out a path its locale cannot spell
				throw new Error(
					"a file did not reach the page; a non-ASCII path needs a UTF-8 locale",
				);
			}
			const dataTransfer = new DataTransfer();
			for (const file of files) {
				dataTransfer.items.add(file);
			}
			const target = document.elementFromPoint(x, y);
			if (target === null) {
				throw new Error(`nothing to drop on at ${x}, ${y}`);
			}
			const fire = (type: string): boolean =>
				!target.dispatchEvent(
					new DragEvent(type, {
						bubbles: true,
						cancelable: true,
						clientX: x,
						clientY: y,
						dataTransfer,
					}),
				);
			fire("dragenter");
			const isOverTaken = fire("dragover");
			const isDropTaken = fire("drop");
			return isOverTaken && isDropTaken;
		},
		{ ...point, fileCount: filePaths.length },
	);
};
