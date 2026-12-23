import { useCallback, useMemo } from "react";

import type { CanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesTypes";
import type { PlaceableStencils } from "../../../../utils/createPlaceableStencils";
import type { Stencil } from "../../../objects/Stencil";
import type { StencilCategory } from "../../../objects/StencilCategory";
import { createDefaultStencilLibraryCategory } from "../utils/createDefaultStencilLibraryCategory";
import type { ResolvedStencilCategory } from "../utils/resolveStencilCategory";
import { resolveStencilCategories } from "../utils/resolveStencilCategory";
import { resolveStencilLabel } from "../utils/resolveStencilLabel";

type ResolvedStencilLibrary = {
	/** The sections, each holding the presets on offer among its ids. */
	librarySections: ResolvedStencilCategory[];
	/** Looks a preset on offer up by id; stable for as long as `stencil` is. */
	resolveLibraryPreset: (presetId: string) => Stencil | undefined;
};

/**
 * The shape library's sections resolved against the presets on offer, and the
 * preset lookup the library panel and the Other shapes popover read.
 *
 * @param sections - The host's `stencilLibrary.sections`; undefined (no library declared) takes the default one (see createDefaultStencilLibraryCategory)
 * @param stencil - The presets on offer (see createPlaceableStencils), memoized by the caller: the sections are resolved again whenever it changes
 * @param messages - The canvas's locale-resolved messages; the default section's heading and the labels its search matches come from them (read only while `sections` is undefined)
 * @param locale - The canvas's `locale`, for the preset labels the default section's search matches
 */
export const useResolvedStencilLibrary = (
	sections: readonly StencilCategory[] | undefined,
	stencil: PlaceableStencils,
	messages: CanvasMessages,
	locale: string,
): ResolvedStencilLibrary => {
	const librarySections = useMemo(
		() =>
			resolveStencilCategories(
				sections ?? [
					createDefaultStencilLibraryCategory(
						stencil,
						messages.stencilLibraryAllShapes,
						(preset) => resolveStencilLabel(preset, messages, locale),
					),
				],
				stencil,
			),
		[sections, stencil, messages, locale],
	);

	// A stable reference, so the memoized panel does not re-render on every dispatch.
	const resolveLibraryPreset = useCallback(
		(presetId: string) => stencil.get(presetId),
		[stencil],
	);

	return { librarySections, resolveLibraryPreset };
};
