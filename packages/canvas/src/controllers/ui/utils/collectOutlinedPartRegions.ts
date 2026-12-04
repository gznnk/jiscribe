import type {
	ObjectPartKindRegistry,
	ObjectPartPlacement,
	ObjectPartPlacementTransform,
} from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { CanvasSelection } from "../../selection/CanvasSelection";
import { collectObjectPartIds } from "../../selection/readers/collectObjectPartIds";

/** A selected part together with the box drawn around it, placed as ObjectPartKindRegistry.resolvePlacement places it. */
export type OutlinedPartRegion = ObjectPartPlacement & {
	/** The part's id within its owner, as the selection's ranges spell it */
	partId: string;
};

/** A picked part's owner, with its frame read for placing the parts by. */
export type OutlinedPartOwner = {
	/** The sole selected object, as readPartOwner looks it up */
	object: ObjectState;
	/** `object` already read by readTransformedFrame, handed to resolvePlacement; null = `object` is no frame, and it is read there */
	transform: ObjectPartPlacementTransform | null;
};

/**
 * The object whose parts the selection picks.
 *
 * @param objects - The canvas's objects, looked up by the selection's id
 * @param selection - What the canvas is pointed at; the part's owner is its sole selected object
 * @returns undefined when no part is picked or the owner is gone
 */
export const readPartOwner = (
	objects: Readonly<Record<string, ObjectState>>,
	selection: CanvasSelection,
): ObjectState | undefined =>
	selection.part === null ? undefined : objects[selection.objectIds[0]];

/**
 * The selected parts that are drawn with a box around them, each with its box.
 *
 * The one answer both the selection overlay (which draws the boxes) and the
 * transform handles (hidden while any box is drawn, TransformControlsLayer)
 * read, so the two never disagree about whether a part is outlined. A kind
 * declaring neither `place` nor `region` — a point a shape is dragged by, say —
 * outlines nothing.
 *
 * @param objects - The canvas's objects, for looking the selection's owner up by id, and handed to the kind's `place` for a part placed against other objects
 * @param registry - The part registry the owner's type declared its kinds in
 * @param selection - What the canvas is pointed at (`state.selection`, whose
 *   `part` the reducer keeps valid, reconcileSelection); the part's owner is the
 *   sole selected object
 * @param partOwner - The owner readPartOwner looked up for this very `objects` and
 *   `selection`, with its frame read once, so every part placed by the owner's
 *   transform shares that frame; omitted = looked up here, and the frame read by
 *   resolvePlacement, a fresh copy per part for a type without `turnAndFlip`
 * @returns The outlined parts in the order collectObjectPartIds expands the
 *   selection into; empty when no part is selected, the owner is gone, its type
 *   has no definition for the kind or one with neither `place` nor `region`. A
 *   part resolvePlacement places nowhere is left out
 * @throws From resolvePlacement, for a kind declaring `region` alone on an owner with no transformed box
 */
export const collectOutlinedPartRegions = (
	objects: Readonly<Record<string, ObjectState>>,
	registry: ObjectPartKindRegistry,
	selection: CanvasSelection,
	partOwner?: OutlinedPartOwner,
): readonly OutlinedPartRegion[] => {
	const { part } = selection;
	const owner = partOwner?.object ?? readPartOwner(objects, selection);
	if (part === null || owner === undefined) {
		return [];
	}
	const definition = registry.get(owner.type, part.kind);
	if (definition === undefined) {
		return [];
	}
	const outlined: OutlinedPartRegion[] = [];
	for (const partId of collectObjectPartIds(part, definition, owner)) {
		const placement = registry.resolvePlacement(
			owner,
			part.kind,
			partId,
			objects,
			partOwner?.transform,
		);
		if (placement !== null) {
			outlined.push({ partId, ...placement });
		}
	}
	return outlined;
};
