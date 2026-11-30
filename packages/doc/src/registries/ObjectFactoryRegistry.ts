import type { Point } from "@jiscribe/geometry";

import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { ObjectFactory } from "../model/objects/types/ObjectFactory";
import type { ObjectType } from "../model/objects/types/ObjectType";
import { DEFAULT_MIN_DRAW_SIZE } from "../model/objects/utils/calcDrawBounds";

/**
 * Registry that manages the `ObjectFactory` for each object type.
 * On the canvas side, registration happens via `applyObjectDefinition()` when
 * `createCanvasRegistries()` builds a bundle.
 *
 * To add a new object type, create an `ObjectFactory` in that type's folder and
 * declare it as the `factory` of that type's definition (`builtinObjectDocDefinitions`
 * for a built-in, the shape definition for a plugin). Callers create through
 * `createDoc` / `createDocFromBounds` and support the new type without any edits.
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

	clear(): void {
		this.entries.clear();
	}
}

export const createObjectFactoryRegistry = (): ObjectFactoryRegistry =>
	new ObjectFactoryRegistry();
