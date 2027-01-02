// A log of the notices the page put up, for a test that has to know what was said and
// not only what is up as it looks.

import type { Page } from "@playwright/test";

/** What the page leaves on its window for the test to read */
type NoticeLogWindow = Window & { shownNoticeTexts: string[] };

/**
 * Records the text of every notice put up, so that one gone again a moment later
 * still counts, and one said twice counts twice.
 *
 * @param page The viewer page, before it is navigated: the log starts with the
 *   document loaded next
 * @param noticeSelector Which notices, as one of `selectors.notice`'s
 */
export async function installNoticeLog(
	page: Page,
	noticeSelector: string,
): Promise<void> {
	await page.addInitScript((selector) => {
		const logWindow = window as unknown as NoticeLogWindow;
		logWindow.shownNoticeTexts = [];
		new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				for (const addedNode of mutation.addedNodes) {
					if (!(addedNode instanceof Element)) {
						continue;
					}
					const notices = addedNode.matches(selector)
						? [addedNode]
						: [...addedNode.querySelectorAll(selector)];
					for (const notice of notices) {
						logWindow.shownNoticeTexts.push(notice.textContent ?? "");
					}
				}
			}
		}).observe(document, { subtree: true, childList: true });
	}, noticeSelector);
}

/** The texts {@link installNoticeLog} has recorded since the page loaded, oldest first */
export async function readNoticeLog(page: Page): Promise<string[]> {
	return await page.evaluate(
		() => (window as unknown as NoticeLogWindow).shownNoticeTexts,
	);
}
