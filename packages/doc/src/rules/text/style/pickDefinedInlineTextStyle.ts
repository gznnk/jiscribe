import { TEXT_INLINE_STYLE_KEYS } from "../../../model/objects/types/text/InlineTextStyle";
import type { InlineTextStyle } from "../../../model/objects/types/text/InlineTextStyle";
import { pickDefined } from "../../../model/objects/utils/pickDefined";

/** Copies the inline fields that are actually set, so a run gains no `undefined`-valued keys. */
export const pickDefinedInlineTextStyle = (
	source: InlineTextStyle,
): InlineTextStyle => pickDefined(source, TEXT_INLINE_STYLE_KEYS);
