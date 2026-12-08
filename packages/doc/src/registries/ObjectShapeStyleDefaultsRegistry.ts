import type { ObjectFeatures } from "../model/objects/types/ObjectFeatures";
import type { ObjectType } from "../model/objects/types/ObjectType";
import { extractShapeStyleDefaults } from "../rules/style/extractShapeStyleDefaults";
import { resolveShapeStyle } from "../rules/style/shapeStyleFallback";
import type {
	ObjectShapeStyleDefaults,
	ResolvedShapeStyle,
} from "../rules/style/shapeStyleFallback";

/**
 * Per-type shape-style defaults: what a shape's style field falls back to when
 * the author left it unset. Registered from each type's own declaration
 * (`extractShapeStyleDefaults`) so the answer is the type's own, and read by
 * every side that draws or reports a shape style.
 *
 * A type registered here contributes nothing to what is saved: the resolution
 * happens per read (`resolveShapeStyle`) and never writes back into the doc or
 * the state, so a field the author omitted stays omitted on the next save.
 *
 * A type absent from the registry resolves to the object's own fields over the
 * shared last resort (SHAPE_STYLE_FALLBACK).
 */
export class ObjectShapeStyleDefaultsRegistry {
	private readonly defaultsByType = new Map<
		ObjectType,
		ObjectShapeStyleDefaults
	>();

	register(type: ObjectType, defaults: ObjectShapeStyleDefaults): void {
		this.defaultsByType.set(type, defaults);
	}

	/**
	 * Registers whatever shape-style defaults a type's definition declares
	 * ({@link extractShapeStyleDefaults}); a definition declaring none leaves the
	 * registry as it was.
	 *
	 * @param type - The object type the definition describes
	 * @param definition - The declaring half of an ObjectDocDefinition: its features and creation defaults
	 */
	registerDefinition(
		type: ObjectType,
		definition: {
			features: ObjectFeatures;
			defaults?: Readonly<Record<string, unknown>>;
		},
	): void {
		const defaults = extractShapeStyleDefaults(
			definition.features,
			definition.defaults,
		);
		if (defaults !== undefined) {
			this.register(type, defaults);
		}
	}

	/**
	 * The defaults of one type, or undefined when it declares none.
	 *
	 * @param type - The object type to look up
	 */
	get(type: ObjectType): ObjectShapeStyleDefaults | undefined {
		return this.defaultsByType.get(type);
	}

	/**
	 * The style one object is drawn with: its own set fields over its type's
	 * defaults over the shared last resort (SHAPE_STYLE_FALLBACK).
	 *
	 * Every field is answered whatever the type's features say, the caller having
	 * already decided which of them its shape has a say about (the style tables
	 * gate the intents, the renderers read only what they draw).
	 *
	 * @param type - The object's type; one with nothing registered contributes no defaults
	 * @param own - The object's own style fields; a field carrying undefined does not shadow the type's default
	 * @returns Every field answered
	 */
	resolveShapeStyle(
		type: ObjectType,
		own: ObjectShapeStyleDefaults,
	): ResolvedShapeStyle {
		return resolveShapeStyle(own, this.get(type));
	}

	clear(): void {
		this.defaultsByType.clear();
	}
}

export const createObjectShapeStyleDefaultsRegistry =
	(): ObjectShapeStyleDefaultsRegistry =>
		new ObjectShapeStyleDefaultsRegistry();
