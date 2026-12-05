import { geometryOf, readNumber, readPoints } from "./readGeometryFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import {
	roundDocCoordinate,
	roundDocPoints,
} from "../rounding/roundDocNumbers";
import { readChildren } from "../tree/readChildren";

/**
 * Shift an object by a delta, mutating it in place. What it holds moves with it: a
 * group's children, which are where its frame comes from, and the children of a type
 * storing a place of its own (a flow), which sit inside it.
 *
 * @param object - Mutated in place, and so is everything it holds
 * @param deltaX - Px to add to every x coordinate; positive moves right
 * @param deltaY - Px to add to every y coordinate; positive moves down
 * @param definitions - Type table `features.geometry` and `features.children` are read from; a type it does not know is left as it is
 */
export const translateObject = (
	object: ObjectRecord,
	deltaX: number,
	deltaY: number,
	definitions: DocDefinitions,
): void => {
	switch (geometryOf(object, definitions)) {
		// A point shape is placed by the same pair as a rect; only its size differs
		case "point":
		case "rect":
			object.x = readNumber(object.x) + deltaX;
			object.y = readNumber(object.y) + deltaY;
			break;
		case "ellipse":
			object.cx = readNumber(object.cx) + deltaX;
			object.cy = readNumber(object.cy) + deltaY;
			break;
		case "poly":
			object.points = readPoints(object.points).map((point) => ({
				x: point.x + deltaX,
				y: point.y + deltaY,
			}));
			break;
		default:
			break;
	}
	for (const child of readChildren(object, definitions)) {
		translateObject(child, deltaX, deltaY, definitions);
	}
};

/**
 * Put the coordinates {@link translateObject} writes on the grid a document stores
 * (roundDocCoordinate), mutating the object in place, and what it holds with it.
 * Sizes and rotation are left alone, and a value already on the grid is not written.
 *
 * @param object - Mutated in place, and so is everything it holds
 * @param definitions - Type table `features.geometry` and `features.children` are read from; a type it does not know is left as it is
 */
export const roundObjectPlace = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): void => {
	const roundField = (key: "x" | "y" | "cx" | "cy"): void => {
		const value = object[key];
		if (typeof value === "number" && roundDocCoordinate(value) !== value) {
			object[key] = roundDocCoordinate(value);
		}
	};
	switch (geometryOf(object, definitions)) {
		case "point":
		case "rect":
			roundField("x");
			roundField("y");
			break;
		case "ellipse":
			roundField("cx");
			roundField("cy");
			break;
		case "poly": {
			const points = readPoints(object.points);
			const roundedPoints = roundDocPoints(points);
			if (
				roundedPoints.some(
					(rounded, index) =>
						rounded.x !== points[index].x || rounded.y !== points[index].y,
				)
			) {
				object.points = roundedPoints;
			}
			break;
		}
		default:
			break;
	}
	for (const child of readChildren(object, definitions)) {
		roundObjectPlace(child, definitions);
	}
};

/**
 * Whether {@link roundObjectPlace} would write anything to `object` or what it holds.
 *
 * @param object - Read, not modified
 * @param definitions - Type table `features.geometry` and `features.children` are read from
 */
export const isObjectPlaceOffGrid = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean => {
	const isOffGrid = (value: unknown): boolean =>
		typeof value === "number" && roundDocCoordinate(value) !== value;
	let offGrid = false;
	switch (geometryOf(object, definitions)) {
		case "point":
		case "rect":
			offGrid = isOffGrid(object.x) || isOffGrid(object.y);
			break;
		case "ellipse":
			offGrid = isOffGrid(object.cx) || isOffGrid(object.cy);
			break;
		case "poly":
			offGrid = readPoints(object.points).some(
				(point) => isOffGrid(point.x) || isOffGrid(point.y),
			);
			break;
		default:
			break;
	}
	return (
		offGrid ||
		readChildren(object, definitions).some((child) =>
			isObjectPlaceOffGrid(child, definitions),
		)
	);
};
