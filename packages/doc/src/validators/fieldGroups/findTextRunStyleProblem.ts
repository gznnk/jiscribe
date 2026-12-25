import { validateTextRunStyleFields } from "./validateTextFields";
import type { TextRunStyleChange } from "../../model/objects/types/text/TextRunMarks";
import {
	TEXT_RUN_MARK_KEYS,
	TEXT_RUN_STYLE_KEYS,
} from "../../model/objects/types/text/TextRunMarks";
import { pickDefined } from "../../model/objects/utils/pickDefined";
import { describeFieldProblems } from "../fields/describeFieldProblems";

/**
 * Why a style change may not be written onto a run, or null when it may: the check
 * a tool or an op makes before it writes, run by the rules the parser judges a
 * document by, so what passes is something a re-parse accepts.
 *
 * @param change - The fields to set on a run. `null` on a mark takes it off and is
 *   never a problem; on a typography field, which cannot be unset, it is one. An
 *   omitted (or `undefined`) field is not asked about
 * @returns Every problem in one sentence that names the fields
 *   (`link: must be …; code: must be …`), or null
 */
export const findTextRunStyleProblem = (
	change: TextRunStyleChange,
): string | null => {
	const written: Record<string, unknown> = pickDefined(
		change,
		TEXT_RUN_STYLE_KEYS,
	);
	for (const markKey of TEXT_RUN_MARK_KEYS) {
		if (written[markKey] === null) {
			delete written[markKey];
		}
	}
	const diagnostics = validateTextRunStyleFields(written, "");
	return diagnostics.length === 0 ? null : describeFieldProblems(diagnostics);
};
