import { type Dispatch, useMemo } from "react";

import type { CanvasNotice } from "../notices/CanvasNotice";
import type { NoticesAction } from "../notices/noticesReducer";

/**
 * Imperative notices API exposed on the `notices` namespace of the Canvas handle
 * (`ref.current.notices`). A host tells the user something here, over the drawing,
 * rather than in chrome of its own beside the canvas.
 *
 * A notice is drawn in preview and under `viewOnly` too, and never in an exported
 * image. It lasts as long as the canvas it was shown on: a host that remounts the
 * canvas under a new React `key` shows it again.
 */
export type CanvasNoticesHandle = {
	/**
	 * Shows a notice, or replaces the one already up under the same id.
	 *
	 * What the user did with an id is remembered until {@link clear}: one they
	 * closed stays away, and one they minimized stays minimized with its content
	 * replaced, so re-sending a notice (in another language, say) does not bring it
	 * back in front of them. To say it anew, `clear` the id and then `show` it.
	 * Showing the id with another `lifetime` counts as a new notice.
	 *
	 * @param notice - See {@link CanvasNotice}. Showing what is already up changes
	 *   nothing, except for a `"timed"` notice, which starts over
	 */
	show(notice: CanvasNotice): void;
	/**
	 * Takes a notice down, and forgets that the user closed or minimized it.
	 *
	 * @param id - The id it was shown under; one that names no notice is ignored
	 */
	clear(id: string): void;
};

/**
 * Builds the stable notices sub-handle assembled into the Canvas handle.
 *
 * @param dispatchNotices - Dispatch of the notices the canvas holds
 *   (useCanvasNotices), which are no part of the controller state the other
 *   namespaces read
 */
export const useNoticesHandle = (
	dispatchNotices: Dispatch<NoticesAction>,
): CanvasNoticesHandle =>
	useMemo(
		() => ({
			show: (notice) => {
				dispatchNotices({
					type: "SHOW",
					notice: { ...notice, source: "host" },
				});
			},
			clear: (id) => {
				dispatchNotices({ type: "CLEAR", address: { source: "host", id } });
			},
		}),
		[dispatchNotices],
	);
