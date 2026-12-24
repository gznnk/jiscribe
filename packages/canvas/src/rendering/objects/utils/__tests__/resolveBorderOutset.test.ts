import { createObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { resolveBorderOutset } from "../resolveBorderOutset";

const registry = createObjectShapeStyleDefaultsRegistry();
registry.register("thick", { strokeWidth: 6 });

const objectOf = (
	type: string,
	stroke: boolean,
	strokeWidth?: number,
): ObjectState =>
	({
		id: "object-1",
		type,
		features: { type, stroke },
		...(strokeWidth !== undefined && { strokeWidth }),
	}) as unknown as ObjectState;

describe("resolveBorderOutset", () => {
	it("is half the object's own border width, over its type's default", () => {
		expect(resolveBorderOutset(objectOf("thick", true, 10), registry)).toBe(5);
	});

	it("is half the type's default, else the shared one, for an object stating none", () => {
		expect(resolveBorderOutset(objectOf("thick", true), registry)).toBe(3);
		expect(resolveBorderOutset(objectOf("plain", true), registry)).toBe(1);
	});

	it("is 0 for a type without a border, whatever width the object carries", () => {
		expect(resolveBorderOutset(objectOf("thick", false, 10), registry)).toBe(0);
	});
});
