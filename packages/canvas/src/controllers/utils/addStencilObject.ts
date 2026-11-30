import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import type { Stencil } from "../ui/objects/Stencil";

/**
 * Adds a shape to the state according to the preset and returns a new CanvasControllerState.
 *
 * Adding an object always modifies the doc, so it is committed here, whether the
 * placement came from a click or a dragEnd (handleGesture's close-out never
 * advances the version itself).
 *
 * @param state - The state to add to; the shape goes to the front of the root
 * @param preset - The stencil the shape is made from
 * @param position - Where the shape is placed, in SVG coordinates, as its factory reads it
 * @param registries - The factory and mapper the shape is made with
 * @returns The state with the shape added and selected alone; its id is `selection.objectIds[0]`
 */
export const addStencilObject = (
	state: CanvasControllerState,
	preset: Stencil,
	position: { x: number; y: number },
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const doc = registries.objectFactory.createDoc(
		preset.objectType,
		position,
		preset.defaultOverrides,
	);
	const objectState = registries.objectMapper.toState(doc);

	return {
		...state,
		objects: {
			...state.objects,
			[objectState.id]: objectState,
		},
		rootIds: [...state.rootIds, objectState.id],
		selection: { objectIds: [objectState.id], part: null },
		multiSelectGroup: null,
		commitVersion: state.commitVersion + 1,
	};
};
