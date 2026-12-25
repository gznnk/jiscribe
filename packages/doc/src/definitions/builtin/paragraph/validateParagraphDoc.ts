import {
	isParagraphKind,
	MAX_LIST_LEVEL,
	ParagraphFeatures,
	ParagraphKinds,
} from "../../../model/objects/primitives/ParagraphDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import {
	enumValidator,
	integerRangeValidator,
	validateFields,
} from "../../../validators/fields/fieldValidators";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * Validates what a paragraph is and how deep it sits in a list. A `listLevel` is
 * held to its range on a paragraph that is no list item too, where nothing reads
 * it: the paragraph may be made one later.
 */
const validateParagraphExtraFields: ObjectDocValidator = (o, path) =>
	validateFields(o, path, {
		kind: enumValidator(
			isParagraphKind,
			`must be one of: ${ParagraphKinds.join(", ")}`,
		),
		listLevel: integerRangeValidator(0, MAX_LIST_LEVEL),
	});

/**
 * Validates a ParagraphDoc: its text (generated from features) and the fields of
 * its own. Where a paragraph may sit is checked in checkStructure.ts, which walks
 * the tree.
 */
export const validateParagraphDoc: ObjectDocValidator = createFrameDocValidator(
	ParagraphFeatures,
	validateParagraphExtraFields,
);
