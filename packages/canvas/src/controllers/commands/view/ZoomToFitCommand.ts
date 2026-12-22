import { calcFitViewport } from "../../utils/camera/calcFitViewport";
import { readZoomRange } from "../../utils/camera/readZoomRange";
import type { ExecutableCommand } from "../CommandTypes";

const PADDING_PX = 48;

export const ZoomToFitCommand: ExecutableCommand = {
	id: "zoomToFit",
	label: { en: "Zoom to Fit", ja: "全体を表示" },
	category: "view",
	shortcuts: {
		mac: [{ code: "Digit0", meta: true }],
		win: [{ code: "Digit0", ctrl: true }],
		default: [{ code: "Digit0", ctrl: true }],
	},

	canExecute: (state) => state.rootIds.length > 0,

	execute: (state, registries) => {
		const fitted = calcFitViewport(
			state.objects,
			{
				width: state.viewport.width,
				height: state.viewport.height,
				padding: PADDING_PX,
				zoomRange: readZoomRange(state),
			},
			registries,
		);
		// For degenerate targets (no extent to fit to), keep the current viewport
		// (consistent with the "no targets" no-op guard).
		if (!fitted) {
			return state;
		}
		return { ...state, viewport: fitted };
	},
};
