import type { CurvedPoly } from "@jiscribe/doc";
import {
	calcRotatedPoint,
	degreesToRadians,
	mapPolyVertex,
} from "@jiscribe/geometry";
import type { Point } from "@jiscribe/geometry";

import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { PolygonState } from "../../../states/objects/primitives/polygon/PolygonState";
import type { PolylineState } from "../../../states/objects/primitives/polyline/PolylineState";

/**
 * Group transform handling for Poly-family shapes (Polygon, Polyline).
 * Transforms each vertex according to the group's transform, and each handle
 * offset by its linear part (the rotations and the scale, no translation).
 */
export function transformPolyByGroup<T extends PolygonState | PolylineState>(
	poly: T,
	transformRootGroupStartState: GroupState,
	transformRootGroupEndState: GroupState,
): T {
	const groupScaleX =
		transformRootGroupStartState.width !== 0
			? transformRootGroupEndState.width / transformRootGroupStartState.width
			: 1;
	const groupScaleY =
		transformRootGroupStartState.height !== 0
			? transformRootGroupEndState.height / transformRootGroupStartState.height
			: 1;

	const scaleFactorX =
		transformRootGroupStartState.scaleX *
		transformRootGroupEndState.scaleX *
		groupScaleX;
	const scaleFactorY =
		transformRootGroupStartState.scaleY *
		transformRootGroupEndState.scaleY *
		groupScaleY;
	const startRotationRad = degreesToRadians(
		-transformRootGroupStartState.rotation,
	);
	const endRotationRad = degreesToRadians(transformRootGroupEndState.rotation);

	const transformPosition = (point: Point): Point => {
		// 1. Undo the group's rotation (convert to the local coordinate system)
		const inversedPoint = calcRotatedPoint(
			point.x,
			point.y,
			transformRootGroupStartState.cx,
			transformRootGroupStartState.cy,
			startRotationRad,
		);

		// 2. Compute the offset in the group's internal local coordinate system and apply scale
		const localOffsetX =
			(inversedPoint.x - transformRootGroupStartState.cx) *
			transformRootGroupStartState.scaleX *
			transformRootGroupEndState.scaleX;
		const localOffsetY =
			(inversedPoint.y - transformRootGroupStartState.cy) *
			transformRootGroupStartState.scaleY *
			transformRootGroupEndState.scaleY;

		// 3. Apply the group's scale change
		const dx = localOffsetX * groupScaleX;
		const dy = localOffsetY * groupScaleY;

		// 4. Apply the new group rotation (convert back to the absolute coordinate system)
		return calcRotatedPoint(
			transformRootGroupEndState.cx + dx,
			transformRootGroupEndState.cy + dy,
			transformRootGroupEndState.cx,
			transformRootGroupEndState.cy,
			endRotationRad,
		);
	};

	const transformOffset = (offset: Point): Point => {
		const local = calcRotatedPoint(offset.x, offset.y, 0, 0, startRotationRad);
		return calcRotatedPoint(
			local.x * scaleFactorX,
			local.y * scaleFactorY,
			0,
			0,
			endRotationRad,
		);
	};

	return {
		...poly,
		points: poly.points.map((vertex) =>
			mapPolyVertex(vertex, transformPosition, transformOffset),
		),
	};
}

/**
 * Rotates every vertex of a Poly-family shape (Polygon, Polyline) about `center`
 * (world coordinates) by `rotationDeltaDeg` degrees, clockwise on screen; each
 * handle offset turns by the same angle.
 */
export function rotatePolyAboutCenter<T extends CurvedPoly>(
	poly: T,
	center: Point,
	rotationDeltaDeg: number,
): T {
	const rotationDeltaRad = degreesToRadians(rotationDeltaDeg);
	const rotatedPoints = poly.points.map((vertex) =>
		mapPolyVertex(
			vertex,
			(point) =>
				calcRotatedPoint(
					point.x,
					point.y,
					center.x,
					center.y,
					rotationDeltaRad,
				),
			(offset) => calcRotatedPoint(offset.x, offset.y, 0, 0, rotationDeltaRad),
		),
	);

	return {
		...poly,
		points: rotatedPoints,
	};
}

/**
 * Group rotation handling for Poly-family shapes (Polygon, Polyline).
 * Rotates each vertex around the group's center.
 *
 * @param poly - The Poly to rotate
 * @param rotationRootGroup - State of the group that anchors the rotation
 * @param endGroupRotation - The group's final rotation angle
 * @returns The rotated Poly
 */
export function rotatePolyByGroup<T extends PolygonState | PolylineState>(
	poly: T,
	rotationRootGroup: GroupState,
	endGroupRotation: number,
): T {
	return rotatePolyAboutCenter(
		poly,
		{ x: rotationRootGroup.cx, y: rotationRootGroup.cy },
		endGroupRotation - rotationRootGroup.rotation,
	);
}
