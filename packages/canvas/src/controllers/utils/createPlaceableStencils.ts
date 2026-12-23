import { holdsNestedDoc } from "@jiscribe/doc";

import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import type { Stencil } from "../ui/objects/Stencil";
import type { StencilRegistry } from "../ui/objects/StencilRegistry";

/** The presets on offer: the lookups of a {@link StencilRegistry}, without its registration. */
export type PlaceableStencils = Pick<StencilRegistry, "get" | "all">;

/**
 * The presets a person can place in the document they are editing: every
 * registered one, less, inside a `canvas` object, those of a type holding a
 * document, since canvases nest one level deep.
 *
 * Whatever offers a preset, arms one or starts dragging one looks it up here, so
 * one left out is to them the same as one never registered.
 *
 * @param registries - The canvas's own registries. What a type holds is read
 *   from its registered features, so a preset of an unregistered type is kept
 * @param isCanvasEntered - Whether the person is editing inside a `canvas` object
 * @returns The stencil registry itself while outside; while inside, a view that
 *   reads it at each call
 */
export const createPlaceableStencils = (
	registries: Pick<ICanvasRegistries, "stencil" | "objectMapper">,
	isCanvasEntered: boolean,
): PlaceableStencils => {
	const { stencil, objectMapper } = registries;
	if (!isCanvasEntered) {
		return stencil;
	}
	const isPlaceable = (preset: Stencil): boolean =>
		!holdsNestedDoc(objectMapper.getFeatures(preset.objectType));
	return {
		get: (id) => {
			const preset = stencil.get(id);
			return preset !== undefined && isPlaceable(preset) ? preset : undefined;
		},
		all: () => stencil.all().filter(isPlaceable),
	};
};
