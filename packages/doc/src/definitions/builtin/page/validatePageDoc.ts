import { isBoolean } from "@jiscribe/basic-validators";

import { PageFeatures } from "../../../model/objects/primitives/PageDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import {
	enumValidator,
	validateFields,
} from "../../../validators/fields/fieldValidators";
import { createFrameDocValidator } from "../../createFrameDocValidator";

const validatePageExtraFields: ObjectDocValidator = (o, path) =>
	validateFields(o, path, {
		headingNumbers: enumValidator(isBoolean, "must be a boolean"),
	});

/**
 * Validates a PageDoc. Its `children`, and where a page may sit, are checked in
 * checkStructure.ts, which walks the tree.
 */
export const validatePageDoc: ObjectDocValidator = createFrameDocValidator(
	PageFeatures,
	validatePageExtraFields,
);
