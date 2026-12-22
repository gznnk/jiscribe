import { PRECISION } from "@jiscribe/doc";
import { roundToDecimal } from "@jiscribe/geometry";

import { readZoomRange } from "../../utils/camera/readZoomRange";
import { stepZoomOut } from "../../utils/camera/zoom";
import type { ExecutableCommand } from "../CommandTypes";

export const ZoomOutCommand: ExecutableCommand = {
	id: "zoomOut",
	label: { en: "Zoom Out", ja: "ズームアウト" },
	category: "view",
	shortcuts: {
		mac: [{ code: "Minus", meta: true }],
		win: [{ code: "Minus", ctrl: true }],
		default: [{ code: "Minus", ctrl: true }],
	},

	canExecute: (state) => state.viewport.zoom > readZoomRange(state).min,

	execute: (state) => {
		const { viewport } = state;
		const newZoom = stepZoomOut(viewport.zoom, readZoomRange(state));

		const centerX = viewport.minX + viewport.width / (2 * viewport.zoom);
		const centerY = viewport.minY + viewport.height / (2 * viewport.zoom);
		const newMinX = centerX - viewport.width / (2 * newZoom);
		const newMinY = centerY - viewport.height / (2 * newZoom);

		return {
			...state,
			viewport: {
				...viewport,
				zoom: newZoom,
				minX: roundToDecimal(newMinX, PRECISION.COORDINATE),
				minY: roundToDecimal(newMinY, PRECISION.COORDINATE),
			},
		};
	},
};
