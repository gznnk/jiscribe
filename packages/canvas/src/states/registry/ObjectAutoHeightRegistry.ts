import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";

/**
 * Which types are offered the switch between a stated height and one following
 * the text. Registered from each type's own declarations (`offersAutoHeightSwitch`:
 * a type a document may leave `height` out of, `supportsAutoHeight`, that also
 * declares `resize`) so the canvas offers the switch only where the parser accepts
 * the resulting document, and read by the two sides that offer it: the sidebar row
 * and the command behind it.
 *
 * A type absent from here is never switched, which is every type that draws its
 * label outside its outline, divides its box into bands, stores no height at
 * all, or is never resized.
 */
export class ObjectAutoHeightRegistry {
	private readonly types = new Set<ObjectType>();

	register(type: ObjectType): void {
		this.types.add(type);
	}

	/**
	 * Whether the canvas offers this type the switch between a stated height and
	 * one following its text (offersAutoHeightSwitch).
	 *
	 * @param type - The object type; an unregistered one answers false
	 */
	supports(type: ObjectType): boolean {
		return this.types.has(type);
	}

	clear(): void {
		this.types.clear();
	}
}

export const createObjectAutoHeightRegistry = (): ObjectAutoHeightRegistry =>
	new ObjectAutoHeightRegistry();
