import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";
import { isUnresizableFrame } from "@jiscribe/doc/model/objects/types/TransformFeatures";

import type { ObjectState } from "../../../states/objects/base/ObjectState";

/**
 * Which resize handles a type puts on the transform frame of a single selection:
 * a narrowing of what its declaration allows. A frame type declaring no `resize`
 * in `features.transform` (isUnresizableFrame) has none whatever it registers
 * here (ObjectTransformHandlesRegistry.resolve).
 *
 * Scoped to the handles alone: the selection outline, snapping, the marquee and
 * every bounding-box consumer keep treating the shape as the box it is, so
 * turning a handle off costs nothing elsewhere. A type whose size is derived
 * from its own content turns `resize` off so the handles cannot contradict the
 * derivation — or keeps the handles and has its resizer read the dragged axes
 * from `ObjectContentResizeContext.resizedAxes`.
 *
 * Whether the rotation knob is drawn is not declared here: it follows the
 * selection (readAllowedSelectionTransforms), a frame type never turned saying
 * so by leaving `turnAndFlip` out of `features.transform`.
 */
export type ObjectTransformHandles = {
	/**
	 * Which resize handles are drawn. Omitted = all eight for a type declaring
	 * `resize` (and for a `"poly"` or `"none"` type, which resizes by its points or
	 * what it holds); none for a frame type declaring no `resize`. `"width"` draws the
	 * left and right ones alone: they move a vertical edge only, so they are the
	 * pair a box may offer while its height stays derived from its own content.
	 * `"bottom"` draws the bottom one alone: it moves the bottom edge only, the one a
	 * box may offer while something else decides its top, left and width.
	 */
	resize?: boolean | "width" | "bottom";
};

/** {@link ObjectTransformHandles} with its omission decided (see resolveTransformHandles). */
export type ResolvedTransformHandles = Required<ObjectTransformHandles>;

/**
 * What a type declares as its handles: one answer for every object of it, or a
 * function asked per object. The second form exists for a type whose objects do
 * not all take the same handles — a `text` measured in both directions offers
 * none, and one wrapping in a stored width offers the two that change it.
 *
 * A function must hand back one of a fixed set of values rather than a freshly
 * built object: `TransformControls` is memoized on the declaration it is given,
 * so a new object per call would re-render the frame on every canvas update.
 */
export type ObjectTransformHandlesDeclaration<
	TState extends ObjectState = ObjectState,
> = ObjectTransformHandles | ((state: TState) => ObjectTransformHandles);

/** What a frame type declaring no `resize` resolves to, shared so a memo holds. */
const NO_RESIZE_HANDLES: ObjectTransformHandles = Object.freeze({
	resize: false,
});

/**
 * Per-type registry of transform-handle declarations. Types without a
 * registered declaration get every handle their declaration allows (see
 * resolve and resolveTransformHandles).
 */
export class ObjectTransformHandlesRegistry {
	private readonly declarations = new Map<
		ObjectType,
		ObjectTransformHandlesDeclaration
	>();

	register(type: ObjectType, handles: ObjectTransformHandlesDeclaration): void {
		this.declarations.set(type, handles);
	}

	get(type: ObjectType): ObjectTransformHandlesDeclaration | undefined {
		return this.declarations.get(type);
	}

	/**
	 * The declaration that applies to one object, its type's function form
	 * already asked of it, held to what its type's `features.transform` allows.
	 *
	 * @param object - The object the frame is drawn around; its type, its
	 *   `features` (the type's declaration; a state carrying none, such as a
	 *   selection's synthesized frame, counts as resizable) and whatever that
	 *   type's own function reads are looked at
	 * @returns One shared `{ resize: false }` for a frame type declaring no
	 *   `resize` (isUnresizableFrame), the type's function not asked; else the
	 *   type's declaration, or undefined when it registered none — which means
	 *   every handle
	 */
	resolve(object: ObjectState): ObjectTransformHandles | undefined {
		if (object.features !== undefined && isUnresizableFrame(object.features)) {
			return NO_RESIZE_HANDLES;
		}
		const declaration = this.declarations.get(object.type);
		return typeof declaration === "function"
			? declaration(object)
			: declaration;
	}

	clear(): void {
		this.declarations.clear();
	}
}

export const createObjectTransformHandlesRegistry =
	(): ObjectTransformHandlesRegistry => new ObjectTransformHandlesRegistry();

/**
 * Decides which handles the transform frame draws for one object type.
 *
 * @param handles - What ObjectTransformHandlesRegistry.resolve gives for the object, which has already held it to its type's `resize`. Omitted, or with `resize` omitted, means every resize handle is drawn
 * @returns `resize` decided; `false` with a selection that may not be turned (readAllowedSelectionTransforms) leaves the frame nothing to draw
 */
export const resolveTransformHandles = (
	handles?: ObjectTransformHandles,
): ResolvedTransformHandles => ({
	resize: handles?.resize ?? true,
});
