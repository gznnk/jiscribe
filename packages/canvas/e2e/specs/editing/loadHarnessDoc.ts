import type { Page } from "@playwright/test";

/**
 * Swaps the harness canvas's document through the hook mountPluginHarness installs,
 * as a host handing in another one does.
 *
 * @param docText - The document as `.jis.json` text; one the parser refuses throws
 */
export const loadHarnessDoc = async (
	page: Page,
	docText: string,
): Promise<void> => {
	await page.evaluate((text) => {
		const hook = (
			window as unknown as { __setHarnessDoc?: (docText: string) => void }
		).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, docText);
};
