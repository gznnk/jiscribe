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
	/** Lets the page have the answer without its body, as one cut off half way leaves it */
	answerWithoutBody: () => void;
};

/** What the page is let have of the answer */
type AnswerOutcome = "answered" | "bodyless" | "lost";

/**
 * Lets the page's next write through to the host and holds its answer back. The
 * writes after that one go to whatever was routed before, or through untouched.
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
	let resolveOutcome = (_outcome: AnswerOutcome): void => {};
	const outcome = new Promise<AnswerOutcome>((resolve) => {
		resolveOutcome = resolve;
	});
	let isHolding = true;
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() !== "PUT" || !isHolding) {
				await route.fallback();
				return;
			}
			isHolding = false;
			const response = await route.fetch();
			resolveWritten(route.request().postData() ?? "");
			switch (await outcome) {
				case "answered":
					await route.fulfill({ response });
					return;
				case "bodyless":
					await route.fulfill({ response, body: "" });
					return;
				case "lost":
					await route.abort();
			}
		},
	);
	return {
		written,
		answer: () => {
			resolveOutcome("answered");
		},
		lose: () => {
			resolveOutcome("lost");
		},
		answerWithoutBody: () => {
			resolveOutcome("bodyless");
		},
	};
}
