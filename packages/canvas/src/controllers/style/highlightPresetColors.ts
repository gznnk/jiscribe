import type { ColorPreset } from "./ColorPreset";

/**
 * The colors text is highlighted with, the first being the one the
 * `toggleHighlight` command starts from. The PRESET_COLORS of the same names at an
 * opacity every one of them keeps the ink readable at: a contrast of 4.5 or more
 * against `objectInk`, over the canvas and an object's surface, in the light and
 * the dark theme alike.
 */
export const HIGHLIGHT_PRESET_COLORS: readonly ColorPreset[] = [
	{ value: "#eab30880", name: "Yellow" },
	{ value: "#22c55e80", name: "Green" },
	{ value: "#3b82f680", name: "Blue" },
	{ value: "#ec489980", name: "Pink" },
	{ value: "#f9731680", name: "Orange" },
	{ value: "#6b728080", name: "Gray" },
];
