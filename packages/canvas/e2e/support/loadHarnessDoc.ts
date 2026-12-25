import type { Page } from "@playwright/test";

/**
 * Swaps the harness canvas's document through the hook mountPluginHarness installs,
 * as a host handing in another one does.
 *
 * @param docText - The document as `.jis.json` text; one the parser refuses throws
 * @param docLoadId - Given, the swap is the load of another document, as a host's
 *   `docLoadId` declares it; left out, an edit of the one on screen made elsewhere
 */
export const loadHarnessDoc = async (
	page: Page,
	docText: string,
	docLoadId?: string,
): Promise<void> => {
	await page.evaluate(
		([text, loadId]) => {
			const hook = (
				window as unknown as {
					__setHarnessDoc?: (docText: string, docLoadId?: string) => void;
				}
			).__setHarnessDoc;
			if (!hook) {
				throw new Error(
					"__setHarnessDoc is undefined (harness hook not installed)",
				);
			}
			hook(text, loadId);
		},
		[docText, docLoadId] as const,
	);
};
