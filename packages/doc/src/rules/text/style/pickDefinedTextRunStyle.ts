import { TEXT_RUN_STYLE_KEYS } from "../../../model/objects/types/text/TextRunMarks";
import type { TextRunStyle } from "../../../model/objects/types/text/TextRunMarks";
import { pickDefined } from "../../../model/objects/utils/pickDefined";

/**
 * The style fields of a run that are actually set, so a run built from them gains no
 * `undefined`-valued keys.
 *
 * @param source - A run, or any object carrying a run's style; its `text` and every
 *   other field stay behind
 * @returns A fresh object in the order of TEXT_RUN_STYLE_KEYS, `{}` when `source` sets none
 */
export const pickDefinedTextRunStyle = (source: TextRunStyle): TextRunStyle =>
	pickDefined(source, TEXT_RUN_STYLE_KEYS);
