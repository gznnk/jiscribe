import type { Mark } from "prosemirror-model";

import type { PageMarkName } from "./PageMarkName";
import { pageSchema } from "./pageSchema";

const markNames = Object.keys(pageSchema.marks) as PageMarkName[];

/** One mark for each field of a run's style that is set, whatever its value. */
export const createRunMarks = (
	runStyle: Readonly<Partial<Record<PageMarkName, unknown>>>,
): Mark[] =>
	markNames.flatMap((markName) => {
		const value = runStyle[markName];
		return value === undefined
			? []
			: [pageSchema.marks[markName].create({ value })];
	});
