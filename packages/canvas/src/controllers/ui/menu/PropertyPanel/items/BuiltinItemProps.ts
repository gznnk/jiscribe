import type { CanvasControllerState } from "../../../../CanvasTypes";
import type { StyleIntentUpdater } from "../../ObjectMenu/ObjectMenuTypes";
import type { PropertyPanelTransformUpdater } from "../PropertyPanelTypes";

/**
 * What the built-in sidebar rows are drawn from. The whole controller state is
 * for the rows that state things no style intent covers — the transform frame
 * and its two switches, the meta target, whether a command is available. A row
 * that reads only the selection's style is not handed it, since the state is new
 * on every frame of a drag and would defeat the row's `memo`; it reads the style
 * through the shared reader (useSelectionStyle), which holds still through a
 * move drag. One that needs a little more is handed just that (TextFormatItem).
 * A plugin row gets the narrowed {@link PropertyPanelItemProps} instead.
 */
export type BuiltinItemProps = {
	canvasState: CanvasControllerState;
	onStyleIntent: StyleIntentUpdater;
	onTransformUpdate: PropertyPanelTransformUpdater;
};
