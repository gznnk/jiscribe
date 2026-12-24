import type { ObjectDoc } from "../src/model/objects/base/ObjectDoc";
import { EdgeAnchorSides } from "../src/model/objects/types/EndpointRef";
import type { ObjectDocDefinition } from "../src/plugin/ObjectDocDefinition";

/**
 * What is wrong with the `layoutConnectPlaces` a type answers for an object: a place
 * without a point, a point off its side (a `t` outside 0..1, or no number), an id
 * `extraConnectPointIds` does not answer for the object, and an id used twice. None of
 * them throws when the drawing is laid out: the connector's end stays where it is, or
 * goes to a point of another place (listLayoutConnectPlaces, findLayoutConnectPlace).
 *
 * @param object - The doc the declarations are answered for, as it is stored
 * @param definition - The object's type's declarations
 * @returns One line per fault, naming the place by its index; empty for a type that declares no places
 */
export const listLayoutConnectPlaceFaults = (
	object: ObjectDoc,
	{
		extraConnectPointIds,
		layoutConnectPlaces,
	}: Pick<ObjectDocDefinition, "extraConnectPointIds" | "layoutConnectPlaces">,
): string[] => {
	const offeredIds = new Set(extraConnectPointIds?.(object));
	const usedIds = new Set<string>();
	return (layoutConnectPlaces?.(object) ?? []).flatMap((place, index) => {
		const faults: string[] = [];
		if (EdgeAnchorSides.every((side) => place[side] === undefined)) {
			faults.push(`place ${index} has no point`);
		}
		for (const side of EdgeAnchorSides) {
			const point = place[side];
			if (point === undefined) {
				continue;
			}
			const { id, t } = point;
			const subject = `place ${index}, ${side}, ${JSON.stringify(id)}`;
			if (!(t >= 0 && t <= 1)) {
				faults.push(`${subject}: t is ${t}, not in 0..1`);
			}
			if (!offeredIds.has(id)) {
				faults.push(`${subject}: not a connect point of the object`);
			}
			if (usedIds.has(id)) {
				faults.push(`${subject}: used by an earlier point`);
			}
			usedIds.add(id);
		}
		return faults;
	});
};
