import type { PARAGRAPH_TEXT_RUN_KEYS } from "@jiscribe/doc";

/** The fields a run may be styled by here (PARAGRAPH_TEXT_RUN_KEYS), each a mark of its own. */
export type PageMarkName = Exclude<
	(typeof PARAGRAPH_TEXT_RUN_KEYS)[number],
	"text"
>;
