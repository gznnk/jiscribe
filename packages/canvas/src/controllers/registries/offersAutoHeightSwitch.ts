import { supportsAutoHeight } from "@jiscribe/doc";
import { isUnresizableFrame } from "@jiscribe/doc/model/objects/types/TransformFeatures";

import type { AnyObjectTypeDefinition } from "../../plugin/ObjectTypeDefinition";

/**
 * Whether the canvas offers a type the switch between a stated height and one
 * following its text: the sidebar's auto-height row and the `toggleAutoHeight`
 * command behind it (ObjectAutoHeightRegistry).
 *
 * A type its documents may leave `height` out of (`supportsAutoHeight`) that
 * also declares `resize`. One declaring none keeps the size it has, so either
 * direction would change a height nothing else may change; the doc op refuses
 * the switch too (`setHeightMode`, which lets `"auto"` through on a shape
 * stating no height). Its documents may still leave `height`
 * out, and such a shape still follows its text: only the switch is withheld.
 *
 * @param definition - The type's UI definition; `features` and `autoHeight` are read
 */
export const offersAutoHeightSwitch = (
	definition: AnyObjectTypeDefinition,
): boolean =>
	supportsAutoHeight(definition) && !isUnresizableFrame(definition.features);
