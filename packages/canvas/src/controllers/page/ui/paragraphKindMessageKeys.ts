import type { ParagraphKind } from "@jiscribe/doc";

import type { CanvasMessageStrings } from "../../../foundation/i18n/CanvasMessagesTypes";

/** Message key of each kind's name. */
export const PARAGRAPH_KIND_MESSAGE_KEYS: Record<
	ParagraphKind,
	keyof CanvasMessageStrings
> = {
	title: "pageKindTitle",
	heading1: "pageKindHeading1",
	heading2: "pageKindHeading2",
	heading3: "pageKindHeading3",
	body: "pageKindBody",
	bullet: "pageKindBullet",
	numbered: "pageKindNumbered",
	quote: "pageKindQuote",
	code: "pageKindCode",
};
