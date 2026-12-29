import { vi } from "vitest";

import { parseRgbaColor } from "../../parseRgbaColor";

/**
 * Stands in for the `CSS` global the test environment has none of, so a check that
 * reaches isCssColor can run. Hex and rgb() are the only colors it knows. Undo it
 * with `vi.unstubAllGlobals`.
 */
export const stubCssColorSupport = (): void => {
	vi.stubGlobal("CSS", {
		supports: (property: string, value: string) =>
			property === "color" && parseRgbaColor(value) !== null,
	});
};
