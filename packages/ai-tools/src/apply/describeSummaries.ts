import type { ObjectSummary } from "@jiscribe/doc";

import { MAX_SUMMARY_CHARS } from "../canvasOps";

/**
 * The summary list as JSON. Over the budget it does not cut through the middle
 * of an object: it returns as many whole entries as fit and says how to get at
 * the rest instead (keeping the result in a form the AI can read back as JSON)
 *
 * @param summaries - The objects listed, in the order the answer names
 * @param restAdvice - The sentence on how to get at what did not fit, which a
 *   canvas and a page answer differently
 */
export const describeSummaries = (
	summaries: readonly ObjectSummary[],
	restAdvice: string,
): string => {
	const json = JSON.stringify(summaries);
	if (json.length <= MAX_SUMMARY_CHARS) {
		return json;
	}
	let charCount = "[]".length;
	let shownCount = 0;
	for (const summary of summaries) {
		charCount += JSON.stringify(summary).length + ",".length;
		if (charCount > MAX_SUMMARY_CHARS) {
			break;
		}
		shownCount += 1;
	}
	return [
		`(showing the first ${shownCount} of ${summaries.length} objects; the whole list is ${json.length} chars. ${restAdvice})`,
		JSON.stringify(summaries.slice(0, shownCount)),
	].join("\n");
};
