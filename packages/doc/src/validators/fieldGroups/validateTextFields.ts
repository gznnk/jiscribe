import { isObject, isString } from "@jiscribe/basic-validators";

import type { LABEL_TEXT_KEYS } from "../../model/objects/base/TextStyleDoc";
import type { InlineTextStyle } from "../../model/objects/types/text/InlineTextStyle";
import type { PARAGRAPH_TEXT_RUN_KEYS } from "../../model/objects/types/text/RichText";
import { isTextAlign } from "../../model/objects/types/text/TextAlign";
import type { TextBaseStyle } from "../../model/objects/types/text/TextBaseStyle";
import { FONT_SIZE_MIN } from "../../model/objects/types/text/TextBaseStyle";
import type { TextEmphasisStyle } from "../../model/objects/types/text/TextEmphasisStyle";
import {
	hasTextLinkUrlForm,
	isTextLinkUrl,
	TEXT_LINK_URL_REQUIREMENT,
} from "../../model/objects/types/text/TextLinkUrl";
import type {
	TextRunMarks,
	TextRunStyle,
} from "../../model/objects/types/text/TextRunMarks";
import type { TextSlotStyle } from "../../model/objects/types/text/TextSlot";
import type { TextStyleKeyOf } from "../../model/objects/types/text/TextType";
import { isTextVerticalBasis } from "../../model/objects/types/text/TextVerticalBasis";
import { isVerticalAlign } from "../../model/objects/types/text/VerticalAlign";
import { AUTO_COLOR, isAutoColor } from "../../model/objects/utils/autoColor";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import {
	colorValidator,
	cssValueValidator,
	enumValidator,
	numberValidator,
	stringValidator,
	validateFields,
} from "../fields/fieldValidators";
import type { DocFieldValidator } from "../fields/fieldValidators";

/** The ground typography, in the order of `TEXT_BASE_STYLE_KEYS`. */
const textBaseStyleValidators = {
	fontColor: colorValidator,
	fontSize: numberValidator(FONT_SIZE_MIN),
	fontFamily: cssValueValidator("font-family"),
} as const satisfies Record<keyof TextBaseStyle, DocFieldValidator>;

/** The emphasis typography, in the order of `TEXT_EMPHASIS_STYLE_KEYS`. */
const textEmphasisStyleValidators = {
	fontWeight: cssValueValidator("font-weight"),
	fontStyle: cssValueValidator("font-style"),
	textDecoration: cssValueValidator("text-decoration"),
} as const satisfies Record<keyof TextEmphasisStyle, DocFieldValidator>;

/**
 * The inline typography, in the order of `TEXT_INLINE_STYLE_KEYS`: a slot's, and the
 * half of a run's style it overrides.
 */
const inlineTextStyleValidators = {
	...textBaseStyleValidators,
	...textEmphasisStyleValidators,
} as const satisfies Record<keyof InlineTextStyle, DocFieldValidator>;

/**
 * A run's link. The parser strips a URL it does not open before this runs, so what
 * refuses one is a document built or edited in memory.
 */
const textLinkValidator: DocFieldValidator = (value, path) => {
	if (!isString(value)) {
		return stringValidator(value, path);
	}
	if (isTextLinkUrl(value)) {
		return [];
	}
	return [
		{
			path,
			message: TEXT_LINK_URL_REQUIREMENT,
			severity: "error",
			// The schema states the form, and leaves what only a URL parser finds.
			...(hasTextLinkUrlForm(value) ? { beyondSchema: true } : {}),
		},
	];
};

/** A run's highlight: a color as the text's own is, but for `"auto"`, which names no color to paint. */
const highlightValidator: DocFieldValidator = (value, path) =>
	isAutoColor(value)
		? [
				{
					path,
					message: `must be a CSS color other than "${AUTO_COLOR}"`,
					severity: "error",
				},
			]
		: colorValidator(value, path);

/** The marks, in the order of `TEXT_RUN_MARK_KEYS`. */
const textRunMarkValidators = {
	link: textLinkValidator,
	highlight: highlightValidator,
	code: enumValidator(
		(value) => value === true,
		"must be true (a run that is not code leaves it out)",
	),
} as const satisfies Record<keyof TextRunMarks, DocFieldValidator>;

/** Everything a run carries beside its characters, in the order of `TEXT_RUN_STYLE_KEYS`. */
const textRunStyleValidators = {
	...inlineTextStyleValidators,
	...textRunMarkValidators,
} as const satisfies Record<keyof TextRunStyle, DocFieldValidator>;

/**
 * The style a run of a paragraph's text accepts (`PARAGRAPH_TEXT_RUN_KEYS`), in the
 * order of {@link textRunStyleValidators}.
 */
const paragraphTextRunStyleValidators = {
	fontColor: textBaseStyleValidators.fontColor,
	...textEmphasisStyleValidators,
	...textRunMarkValidators,
} as const satisfies Record<
	Exclude<(typeof PARAGRAPH_TEXT_RUN_KEYS)[number], "text">,
	DocFieldValidator
>;

/** The alignment fields, which place the whole block and so have no per-run counterpart. */
const textBlockStyleValidators = {
	textAlign: enumValidator(isTextAlign, "must be one of: left, center, right"),
	verticalAlign: enumValidator(
		isVerticalAlign,
		"must be one of: top, middle, bottom",
	),
} as const satisfies Record<
	Exclude<keyof TextSlotStyle, keyof InlineTextStyle>,
	DocFieldValidator
>;

/**
 * A slot's whole styling: the alignment that places the block before the inline
 * half, so the iteration order matches `TEXT_SLOT_STYLE_KEYS` and, with it, the
 * order the diagnostics come out in.
 */
const textSlotStyleValidators = {
	...textBlockStyleValidators,
	...inlineTextStyleValidators,
} as const satisfies Record<keyof TextSlotStyle, DocFieldValidator>;

/**
 * The styling a source-language body accepts: the `"source"` row of
 * `TEXT_STYLE_KEYS_BY_TYPE` (the slot's set less the emphasis half the syntax
 * carries itself), in the same order.
 */
const sourceTextStyleValidators = {
	...textBlockStyleValidators,
	...textBaseStyleValidators,
} as const satisfies Record<TextStyleKeyOf<"source">, DocFieldValidator>;

/**
 * The styling a caption body accepts: the `"label"` / `"innerLabel"` row of
 * `TEXT_STYLE_KEYS_BY_TYPE` (the slot's set less `verticalAlign`), in the same order.
 */
const captionTextStyleValidators = {
	textAlign: textBlockStyleValidators.textAlign,
	...inlineTextStyleValidators,
} as const satisfies Record<TextStyleKeyOf<"label">, DocFieldValidator>;

/** The caption's own fields (`LABEL_TEXT_KEYS`), its background held to the rule a shape's `fill` is. */
const labelTextFieldValidators = {
	labelFill: colorValidator,
} as const satisfies Record<
	(typeof LABEL_TEXT_KEYS)[number],
	DocFieldValidator
>;

/**
 * Validate the styling fields a text carries — `textAlign`, `verticalAlign`,
 * `fontColor` (safe CSS color), `fontSize` (≥ 1), and
 * `fontFamily`/`fontWeight`/`fontStyle`/`textDecoration` (safe CSS values). The
 * same names appear flat on a single-body doc and inside each slot of a keyed
 * one, so both forms validate them through here.
 *
 * @param o - The object carrying the styling: the doc itself, or one of its text slots
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed field; empty when every field is absent or valid
 */
export function validateTextSlotStyleFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return validateFields(o, path, textSlotStyleValidators);
}

/**
 * Validate the style fields of one run: the typography it overrides and its marks
 * (TextRunMarks) — `link` as a URL that may be opened (isTextLinkUrl), `highlight`
 * as a safe CSS color other than `"auto"`, `code` as `true`.
 *
 * @param o - The run, or a style about to be put on one; its `text` is not looked at
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed field, the typography before the marks;
 *   empty when every field is absent or valid
 */
export function validateTextRunStyleFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return validateFields(o, path, textRunStyleValidators);
}

/**
 * Validate one body of text (RichText): the plain string it usually is, or the
 * runs it is written as when parts of it are styled or marked on their own, each
 * checked by {@link validateTextRunStyleFields}.
 *
 * An empty run list is rejected rather than read as an empty text: the type guard
 * lets `[]` through, but the canvas writes an empty body as `""`, so a document
 * holding `[]` would silently change on its next save.
 *
 * @param content - The value written as the text; anything but a string or a non-empty array is rejected
 * @param path - Diagnostic path of the text field, which the run index is appended to
 * @returns One diagnostic per malformed run or field; empty when the text is valid
 */
export function validateRichTextContent(
	content: unknown,
	path: string,
): SemanticDiagnostic[] {
	return validateRichTextByRunStyles(content, path, textRunStyleValidators);
}

/**
 * The check of {@link validateRichTextContent}, each run's style held against the
 * table of the text it is in. A style field missing from the table goes unreported
 * here, as every other field a text cannot hold does.
 */
function validateRichTextByRunStyles(
	content: unknown,
	path: string,
	runStyleValidators: Readonly<Record<string, DocFieldValidator>>,
): SemanticDiagnostic[] {
	if (isString(content)) {
		return [];
	}
	if (!Array.isArray(content)) {
		return [
			{
				path,
				message: "must be a string, or an array of runs to style parts of it",
				severity: "error",
			},
		];
	}
	if (content.length === 0) {
		return [
			{
				path,
				message:
					'must not be an empty list of runs: write "" for an empty text, or leave the field out',
				severity: "error",
			},
		];
	}
	return content.flatMap((run, index) => {
		const runPath = `${path}[${index}]`;
		if (!isObject(run)) {
			return [
				{
					path: runPath,
					message: "must be an object with a text field",
					severity: "error",
				},
			];
		}
		return [
			...(isString(run.text)
				? []
				: [
						{
							path: `${runPath}.text`,
							message: "must be a string",
							severity: "error" as const,
						},
					]),
			...validateFields(run, runPath, runStyleValidators),
		];
	});
}

/**
 * Validate the placement a single-body doc carries on the object itself
 * (`TEXT_BODY_KEYS`), which the `"body"` and `"source"` text types hold alike (a
 * caption, isCaptionText, has no `verticalAlign` for it to place).
 */
function validateTextBodyFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	if (!("textVerticalBasis" in o) || isTextVerticalBasis(o.textVerticalBasis)) {
		return [];
	}
	return [
		{
			path: `${path}.textVerticalBasis`,
			message: "must be one of: region, frame",
			severity: "error",
		},
	];
}

/**
 * Validate the text group of a single-body doc (features.text: "body"): `text`
 * as one body of text plus the flat styling fields. A keyed object is rejected
 * here — a type whose text is keyed declares `text: "slots"` and validates its
 * own closed slot set (see the record shape).
 *
 * @param o - The doc to check; a missing `text` is valid (it reads as empty)
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed field; empty when the whole group is valid
 */
export function validateTextStyleFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return [
		...("text" in o ? validateRichTextContent(o.text, `${path}.text`) : []),
		...validateTextBodyFields(o, path),
		...validateTextSlotStyleFields(o, path),
	];
}

/**
 * What a source body that is not a string is told. It says what to write instead:
 * a plain run list is rewritten by the migrate stage before this runs
 * (`migrateSourceRuns`), so what reaches here is a value no migration reads, such
 * as a list mixing strings and runs.
 */
const SOURCE_TEXT_MESSAGE =
	"must be a plain string: a source text takes no styled runs, so write the emphasis in the source itself";

/**
 * Validate the text group of a source-language doc (features.text: "source"):
 * the same group {@link validateTextStyleFields} checks, narrowed to what that
 * shape can hold — `text` as a plain string, and the styling less the emphasis
 * half (`textStyleKeysOf`). An emphasis field written anyway goes unreported
 * here, as every other field the type's features do not imply does.
 *
 * @param o - The doc to check; a missing `text` is valid (it reads as empty)
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed field; empty when the whole group is valid
 */
export function validateSourceTextStyleFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return [
		...("text" in o && !isString(o.text)
			? [
					{
						path: `${path}.text`,
						message: SOURCE_TEXT_MESSAGE,
						severity: "error" as const,
					},
				]
			: []),
		...validateTextBodyFields(o, path),
		...validateFields(o, path, sourceTextStyleValidators),
	];
}

/**
 * Validate the fields a `"label"` caption carries beyond its slot's styling
 * (`LABEL_TEXT_KEYS`): `labelFill` as a safe CSS color, `"auto"` included.
 *
 * @param o - The doc to check, or a style about to be written onto one
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed field; empty when every field is absent or valid
 */
export function validateLabelTextFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return validateFields(o, path, labelTextFieldValidators);
}

/**
 * Validate the text group of a caption doc (features.text: "label" /
 * "innerLabel", isCaptionText): the body and the group
 * {@link validateTextStyleFields} checks less `verticalAlign` and the body's
 * placement (`textStyleKeysOf`). A `"label"` caption's own fields are
 * {@link validateLabelTextFields}'s. A field the type cannot hold goes unreported
 * here, as every other field the type's features do not imply does.
 *
 * @param o - The doc to check; a missing `text` is valid (it reads as empty)
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed field; empty when the whole group is valid
 */
export function validateCaptionTextStyleFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return [
		...("text" in o ? validateRichTextContent(o.text, `${path}.text`) : []),
		...validateFields(o, path, captionTextStyleValidators),
	];
}

/**
 * Validate the text group of a paragraph (features.text: "paragraph"): `text` as
 * one body of text, whose runs are checked for the style a paragraph's run holds
 * (`PARAGRAPH_TEXT_RUN_KEYS`). The object itself holds no style field.
 *
 * @param o - The doc to check; a missing `text` is valid (it reads as empty)
 * @param path - Diagnostic path of `o`, which each field name is appended to
 * @returns One diagnostic per malformed run or field; empty when the text is valid
 */
export function validateParagraphTextFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	return "text" in o
		? validateRichTextByRunStyles(
				o.text,
				`${path}.text`,
				paragraphTextRunStyleValidators,
			)
		: [];
}
