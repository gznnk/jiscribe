import { useMemo } from "react";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { useCanvasRegistries } from "../../../../registries/CanvasRegistriesContext";
import type { ObjectMenuSection } from "../ObjectMenuTypes";
import { getMenuSections } from "../utils/getMenuSections";

/**
 * Memoized hook wrapper around {@link getMenuSections}, recomputing only when the selection changes.
 * When `enabled` is false (menu hidden, e.g. during a drag) the computation is skipped entirely so
 * the O(selection) work does not run every frame while the result is not shown.
 */
export const useMenuSections = (
	state: CanvasControllerState,
	enabled: boolean,
): ObjectMenuSection[] => {
	const { selection, objects } = state;
	const { objectMenu, objectPartKind } = useCanvasRegistries();

	return useMemo(
		() => (enabled ? getMenuSections(state, objectMenu, objectPartKind) : []),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[enabled, selection, objects, objectMenu, objectPartKind],
	);
};
