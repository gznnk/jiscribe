import type { ObjectFeatures, Poly, Route } from "@jiscribe/doc";
import type { Frame, Transform } from "@jiscribe/geometry";
import type { Brand, Prettify } from "@jiscribe/utility-types";

import type { ArrowStyleState } from "../base/ArrowStyleState";
import type { FillStyleState } from "../base/FillStyleState";
import type { LabelTextStyleState } from "../base/LabelTextStyleState";
import type { ObjectState } from "../base/ObjectState";
import type { RadiusStyleState } from "../base/RadiusStyleState";
import type { StrokeStyleState } from "../base/StrokeStyleState";
import type { TextStyleState } from "../base/TextStyleState";
import type { AspectLockState, ResizeFloorState } from "../base/TransformState";

/**
 * The runtime geometry each geometry type takes.
 *
 * - `none`: No geometry properties
 * - `rect`/`ellipse`: Frame (keyPoints are stored in DragStartSnapshot.keyPoints)
 * - `poly`: Poly (points array whose vertices may carry handles)
 * - `route`: Route (points array of bare waypoints)
 * - `point`: Frame, its size derived from the content the doc does not store
 *
 * A frame carries the resize floors (ResizeFloorState) whatever its type
 * declares about its transform.
 *
 * Written as a lookup keyed by GeometryType rather than a conditional chain: a
 * geometry added to GeometryType and not here makes the indexed access below
 * fail to compile, where a chain would have let it fall through to `none`.
 */
type GeometryStateByType = {
	none: object;
	rect: Frame & ResizeFloorState;
	ellipse: Frame & ResizeFloorState;
	poly: Poly;
	route: Route;
	point: Frame & ResizeFloorState;
};

/** Geometry fields of a state, picked by the type's declared geometry feature. */
type GeometryState<T extends ObjectFeatures> =
	GeometryStateByType[T["geometry"]];

/**
 * Generic type creator for object state types (runtime in-memory data).
 * Conditionally includes feature interfaces based on provided features.
 * Automatically applies branding to prevent structural type compatibility with Doc types.
 *
 * Key differences from CreateObjectType (Doc):
 * - Uses Frame instead of Rect/Ellipse (runtime representation)
 * - Carries the transform per flag of ObjectFeatures.transform: `rotation` / `scaleX` /
 *   `scaleY` (Transform) for `turnAndFlip`, in place of the doc's `rotation` / `flipX` /
 *   `flipY`, and `lockAspectRatio` (AspectLockState) for `aspectLock`. A frame type
 *   without `turnAndFlip` carries no turn; the canvas reads it as unturned
 *   (readTransformedFrame)
 * - Includes Brand to prevent direct assignment from/to Doc types
 * - Mixes in the same TextStyleState for the text shapes ("body" / "label" /
 *   "innerLabel" / "slots"), the state having one normal form regardless of how the doc spells
 *   its text; a "label" type carries its caption's own fields beside it
 *   (LabelTextStyleState)
 *
 * @template T - ObjectFeatures configuration (shared with Doc)
 * @template S - Unique symbol for branding (prevents direct assignment between types)
 * @template P - Additional properties type (optional)
 *
 * @example
 * ```typescript
 * const RectFeatures = {
 *   type: "rect",
 *   geometry: "rect",
 *   transform: true,
 *   stroke: true,
 *   fill: true,
 * } as const satisfies ObjectFeatures;
 *
 * declare const RectStateBrand: unique symbol;
 * type RectState = CreateObjectState<
 *   typeof RectFeatures,
 *   typeof RectStateBrand
 * >;
 * ```
 */
export type CreateObjectState<
	T extends ObjectFeatures,
	S extends symbol,
	P = object,
> = Prettify<
	ObjectState & { type: T["type"] } & GeometryState<T> &
		(T["transform"] extends true | { turnAndFlip: true } ? Transform : object) &
		(T["transform"] extends true | { aspectLock: true }
			? AspectLockState
			: object) &
		(T["stroke"] extends true ? StrokeStyleState : object) &
		(T["fill"] extends true ? FillStyleState : object) &
		(T["radius"] extends true ? RadiusStyleState : object) &
		(T["arrow"] extends true ? ArrowStyleState : object) &
		(T["text"] extends "body" | "label" | "innerLabel" | "slots"
			? TextStyleState
			: object) &
		(T["text"] extends "label" ? LabelTextStyleState : object) &
		Brand<S> &
		P
>;
