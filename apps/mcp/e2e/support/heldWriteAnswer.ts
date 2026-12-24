// Holds back what becomes of a write, for a test of what the page makes of an answer
// that comes late or not at all.

import type { Page } from "@playwright/test";

import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";

/** The one write held back */
export type HeldWriteAnswer = {
	/** Settles with the text written once the host has taken it into the file */
	written: Promise<string>;
	/** Lets the page have the host's answer */
	answer: () => void;
	/** Cuts the request off, so that the page never learns of the answer */
	lose: () => void;
};

/**
 * Lets the page's next write through to the host and holds its answer back. The
 * writes after that one go through untouched.
 *
 * @param page The viewer page, with the file already open
 */
export async function holdNextWriteAnswer(
	page: Page,
): Promise<HeldWriteAnswer> {
	let resolveWritten = (_text: string): void => {};
	const written = new Promise<string>((resolve) => {
		resolveWritten = resolve;
	});
	let resolveIsAnswered = (_isAnswered: boolean): void => {};
	const isAnswered = new Promise<boolean>((resolve) => {
		resolveIsAnswered = resolve;
	});
	let isHolding = true;
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() !== "PUT" || !isHolding) {
				await route.continue();
				return;
			}
			isHolding = false;
			const response = await route.fetch();
			resolveWritten(route.request().postData() ?? "");
			if (await isAnswered) {
				await route.fulfill({ response });
			} else {
				await route.abort();
			}
		},
	);
	return {
		written,
		answer: () => {
			resolveIsAnswered(true);
		},
		lose: () => {
			resolveIsAnswered(false);
		},
	};
}
