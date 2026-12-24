import type { ObjectType, ObjectDocDefinition } from "@jiscribe/doc";

/**
 * A type's answer to which of its declared connect points are one place met from
 * different sides, for a doc of it: what it declares
 * (`ObjectDocDefinition.layoutConnectPlaces`), less what listLayoutConnectPlaces drops.
 */
export type ObjectLayoutConnectPlacesCalculator = NonNullable<
	ObjectDocDefinition["layoutConnectPlaces"]
>;

/**
 * Per-type registry of the places a type's own connect points belong to, read by the
 * automatic layout so a line on one keeps its place and changes side. An end on a
 * declared point of a type without one stays where it is.
 */
export class ObjectLayoutConnectPlacesRegistry {
	private readonly calculators = new Map<
		ObjectType,
		ObjectLayoutConnectPlacesCalculator
	>();

	register(
		type: ObjectType,
		calculator: ObjectLayoutConnectPlacesCalculator,
	): void {
		this.calculators.set(type, calculator);
	}

	/**
	 * The type's declaration of its places.
	 *
	 * @param type - The object type; an unregistered one answers undefined
	 */
	get(type: ObjectType): ObjectLayoutConnectPlacesCalculator | undefined {
		return this.calculators.get(type);
	}

	clear(): void {
		this.calculators.clear();
	}
}

export const createObjectLayoutConnectPlacesRegistry =
	(): ObjectLayoutConnectPlacesRegistry =>
		new ObjectLayoutConnectPlacesRegistry();
