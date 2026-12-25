import type { CanvasDoc } from "@jiscribe/doc";
import { useState } from "react";

import type { CanvasSidebarsState } from "../CanvasTypes";
import type { CanvasConfig } from "../registries";
import {
	resolveFileScreenKind,
	type FileScreenKind,
} from "../utils/resolveFileScreenKind";

type UseFileScreenParams = {
	doc: CanvasDoc;
	/** The host's `autoFocus`, which is about the first screen alone. */
	autoFocus: boolean;
	/** The host's `initialConfig`; the first one stands for as long as the canvas is mounted. */
	initialConfig: CanvasConfig | undefined;
	/**
	 * Whether the focus is inside the screen in sight. Asked while the change to another
	 * screen is rendered: from the commit on the focus is on body, the leaving screen
	 * having been taken off the page with it.
	 */
	readIsFocusInside: () => boolean;
	/** The sidebars as a canvas last reported them; null while none has. */
	readLastSidebars: () => CanvasSidebarsState | null;
};

/** The screen a file is shown on, and what it is mounted with. */
export type FileScreen = {
	kind: FileScreenKind;
	autoFocus: boolean;
	initialConfig: CanvasConfig | undefined;
};

/**
 * Picks the screen a file is shown on, and what that screen is mounted with.
 *
 * The first screen gets what the host passed. One taking its place, the document having
 * changed from a drawing to a page of text or back, starts as a file just opened: its
 * first view is the document's own rather than `initialConfig.viewport`, which was for
 * the document it came with. What is the person's stays with them: the focus, if the
 * leaving screen had it, and the sidebars as they left them.
 *
 * @returns The screen to mount; `autoFocus` and `initialConfig` hold for as long as it
 *   is, but for the first screen's `autoFocus`, which follows the host's
 */
export const useFileScreen = ({
	doc,
	autoFocus,
	initialConfig,
	readIsFocusInside,
	readLastSidebars,
}: UseFileScreenParams): FileScreen => {
	const [firstInitialConfig] = useState(initialConfig);
	const kind = resolveFileScreenKind(doc, firstInitialConfig?.objectTypes);
	const [shownScreen, setShownScreen] = useState<{
		kind: FileScreenKind;
		/** Null for the first screen. */
		takeover: Pick<FileScreen, "autoFocus" | "initialConfig"> | null;
	}>({ kind, takeover: null });

	// Set while rendering, as the focus has to be read while rendering too; React renders
	// again at once, before any screen is.
	if (shownScreen.kind !== kind) {
		setShownScreen({
			kind,
			takeover: {
				autoFocus: readIsFocusInside(),
				initialConfig: {
					...firstInitialConfig,
					viewport: undefined,
					sidebars: readLastSidebars() ?? firstInitialConfig?.sidebars,
				},
			},
		});
	}

	return {
		kind,
		...(shownScreen.takeover ?? {
			autoFocus,
			initialConfig: firstInitialConfig,
		}),
	};
};
