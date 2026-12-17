import type { Point } from "@jiscribe/geometry";

import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { ObjectType } from "../model/objects/types/ObjectType";
import type { ObjectFactory } from "../plugin/ObjectFactory";
import { DEFAULT_MIN_DRAW_SIZE } from "../rules/geometry/calcDrawBounds";

/**
 * Registry that manages the `ObjectFactory` for each object type.
 * On the canvas side, registration happens via `applyObjectDefinition()` when
 * `createCanvasRegistries()` builds a bundle.
 *
 * To add a new object type, create an `ObjectFactory` in that type's folder and
 * declare it as the `factory` of that type's definition (`builtinObjectDocDefinitions`
 * for a built-in, the shape definition for a plugin). Callers create through
 * `createDoc` / `createDocFromBounds` / `createDocFromPoints` and support the new type without any edits.
 */
export class ObjectFactoryRegistry {
	private readonly entries = new Map<ObjectType, ObjectFactory>();

	register(type: ObjectType, factory: ObjectFactory): void {
		this.entries.set(type, factory);
	}

	get(type: ObjectType): ObjectFactory | undefined {
		return this.entries.get(type);
	}

	/**
	 * Whether the shape supports drag-drawing (creation from given bounds).
	 * Determined by the presence of `createDocFromBounds`.
	 */
	supportsBoundsDrawing(type: ObjectType): boolean {
		return this.entries.get(type)?.createDocFromBounds !== undefined;
	}

	/**
	 * Whether the shape can be drawn vertex by vertex (creation from a list of
	 * vertices). Determined by the presence of both `createDocFromPoints` and
	 * `createDocFromBounds`: the drawing tool is armed only for a shape with the
	 * latter (see `supportsBoundsDrawing`).
	 */
	supportsPathDrawing(type: ObjectType): boolean {
		const factory = this.entries.get(type);
		return (
			factory?.createDocFromPoints !== undefined &&
			factory.createDocFromBounds !== undefined
		);
	}

	/**
	 * Creates a doc of the type through its factory (`ObjectFactory.createDoc`).
	 *
	 * @param type - The object type to create; one with no registered factory throws
	 * @param position - The shape's center, whatever its geometry
	 * @param overrides - Field values replacing the type's defaults
	 */
	createDoc(
		type: ObjectType,
		position: Point,
		overrides?: Record<string, unknown>,
	): ObjectDoc {
		const factory = this.entries.get(type);
		if (!factory) {
			throw new Error(`Unsupported object type: ${type}`);
		}
		return factory.createDoc(position, overrides);
	}

	/**
	 * Creates a doc of the type from the start and end points of a draw drag
	 * (`ObjectFactory.createDocFromBounds`).
	 *
	 * @param type - The object type to create
	 * @param x1 - Drag start x, in the same coordinate space as the other three
	 * @param y1 - Drag start y
	 * @param x2 - Drag end x; may be smaller than `x1`
	 * @param y2 - Drag end y; may be smaller than `y1`
	 * @param overrides - Field values replacing the type's defaults
	 * @param minSize - Extent below which the drag is a misdrag; defaults to DEFAULT_MIN_DRAW_SIZE
	 * @returns null when the type has no registered factory, cannot be drag-drawn (see `supportsBoundsDrawing`), or the drag is below `minSize`
	 */
	createDocFromBounds(
		type: ObjectType,
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		overrides?: Record<string, unknown>,
		minSize = DEFAULT_MIN_DRAW_SIZE,
	): ObjectDoc | null {
		const factory = this.entries.get(type);
		if (!factory?.createDocFromBounds) {
			return null;
		}
		return factory.createDocFromBounds(x1, y1, x2, y2, overrides, minSize);
	}

	/**
	 * Creates a doc of the type from a list of vertices
	 * (`ObjectFactory.createDocFromPoints`).
	 *
	 * @param type - The object type to create
	 * @param points - The vertices in drawing order, in the document's coordinate space; the factory copies them (see `ObjectFactory.createDocFromPoints`)
	 * @param overrides - Field values replacing the type's defaults
	 * @returns null when the type has no registered factory, has no `createDocFromPoints`, or `points` is shorter than the type's minimum
	 */
	createDocFromPoints(
		type: ObjectType,
		points: readonly Point[],
		overrides?: Record<string, unknown>,
	): ObjectDoc | null {
		const factory = this.entries.get(type);
		if (!factory?.createDocFromPoints) {
			return null;
		}
		return factory.createDocFromPoints(points, overrides);
	}

	clear(): void {
		this.entries.clear();
	}
}

export const createObjectFactoryRegistry = (): ObjectFactoryRegistry =>
	new ObjectFactoryRegistry();
