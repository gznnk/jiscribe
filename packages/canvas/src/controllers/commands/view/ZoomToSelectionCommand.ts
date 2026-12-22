import { calcSelectionFitViewport } from "../../utils/camera/calcSelectionFitViewport";
import { readZoomRange } from "../../utils/camera/readZoomRange";
import type { ExecutableCommand } from "../CommandTypes";

const PADDING_PX = 48;

export const ZoomToSelectionCommand: ExecutableCommand = {
	id: "zoomToSelection",
	label: { en: "Zoom to Selection", ja: "選択範囲にズーム" },
	category: "view",
	shortcuts: {
		mac: [{ code: "Digit2", meta: true }],
		win: [{ code: "Digit2", ctrl: true }],
		default: [{ code: "Digit2", ctrl: true }],
	},

	canExecute: (state) => state.selection.objectIds.length > 0,

	execute: (state, registries) => {
		const fitted = calcSelectionFitViewport(
			state.selection.objectIds,
			state.objects,
			{
				width: state.viewport.width,
				height: state.viewport.height,
				padding: PADDING_PX,
				zoomRange: readZoomRange(state),
			},
			registries,
		);
		// For degenerate targets with no extent to fit (both axes size 0, e.g. a
		// single-point Poly or a degenerate Frame), keep the current viewport
		// (consistent with the "no targets" no-op guard).
		if (!fitted) {
			return state;
		}
		return { ...state, viewport: fitted };
	},
};
