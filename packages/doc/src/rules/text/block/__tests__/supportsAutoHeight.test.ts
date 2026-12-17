import { describe, expect, expectTypeOf, it } from "vitest";

import { builtinObjectDocDefinitions } from "../../../../definitions/builtin/builtinObjectDocDefinitions";
import type { SupportsAutoHeight } from "../../../../model/objects/types/CreateObjectType";
import type { ObjectFeatures } from "../../../../model/objects/types/ObjectFeatures";
import { supportsAutoHeight } from "../supportsAutoHeight";

/** A rect-geometry body-text type, the shape of every candidate. */
const boxFeatures: ObjectFeatures = {
	type: "probe",
	geometry: "rect",
	text: "body",
};

describe("supportsAutoHeight", () => {
	it("is true for a box that lays its body out inside itself", () => {
		expect(supportsAutoHeight(boxFeatures)).toBe(true);
	});

	it("is false where there is no stored height to leave out", () => {
		for (const geometry of ["ellipse", "point", "poly", "none"] as const) {
			expect(supportsAutoHeight({ ...boxFeatures, geometry })).toBe(false);
		}
	});

	it("is false for a type whose text is named slots rather than one body", () => {
		expect(supportsAutoHeight({ ...boxFeatures, text: "slots" })).toBe(false);
	});

	it("is false where the type denies what its features imply", () => {
		expect(supportsAutoHeight({ ...boxFeatures, autoHeight: false })).toBe(
			false,
		);
	});

	it("names the built-ins that can be sized from their text", () => {
		const sized = Object.entries(builtinObjectDocDefinitions)
			.filter(([, definition]) => supportsAutoHeight(definition.features))
			.map(([type]) => type);
		// `ellipse` and `text` hold their text but store no height; the rest hold
		// no text at all.
		expect(sized).toEqual(["rect"]);
	});
});

describe("supportsAutoHeight on a source-text type", () => {
	it("is false, the shape drawing its body itself rather than through the shared layout", () => {
		expect(supportsAutoHeight({ ...boxFeatures, text: "source" })).toBe(false);
	});
});

describe("supportsAutoHeight on a label-text type", () => {
	it("is false, the caption being sized from its own text rather than the box", () => {
		expect(supportsAutoHeight({ ...boxFeatures, text: "label" })).toBe(false);
	});
});

// The same features, declared as a type would declare them, for both halves of
// the agreement check below.
const bodyBox = {
	type: "probe",
	geometry: "rect",
	text: "body",
} as const satisfies ObjectFeatures;
const deniedBodyBox = {
	...bodyBox,
	autoHeight: false,
} as const satisfies ObjectFeatures;
const labelBox = {
	...bodyBox,
	text: "label",
} as const satisfies ObjectFeatures;
const slotsBox = {
	...bodyBox,
	text: "slots",
} as const satisfies ObjectFeatures;
const sourceBox = {
	...bodyBox,
	text: "source",
} as const satisfies ObjectFeatures;
const textlessBox = {
	type: "probe",
	geometry: "rect",
} as const satisfies ObjectFeatures;
const bodyEllipse = {
	...bodyBox,
	geometry: "ellipse",
} as const satisfies ObjectFeatures;

/**
 * The Doc type makes `height` optional where SupportsAutoHeight says so; the
 * parser, the ops and the schema ask supportsAutoHeight. Each case pins both
 * answers for one set of features, so the two cannot drift apart.
 */
describe("SupportsAutoHeight agrees with supportsAutoHeight", () => {
	it("on a body box", () => {
		expectTypeOf<SupportsAutoHeight<typeof bodyBox>>().toEqualTypeOf<true>();
		expect(supportsAutoHeight(bodyBox)).toBe(true);
	});

	it("on a body box that denies it", () => {
		expectTypeOf<
			SupportsAutoHeight<typeof deniedBodyBox>
		>().toEqualTypeOf<false>();
		expect(supportsAutoHeight(deniedBodyBox)).toBe(false);
	});

	it("on a label box", () => {
		expectTypeOf<SupportsAutoHeight<typeof labelBox>>().toEqualTypeOf<false>();
		expect(supportsAutoHeight(labelBox)).toBe(false);
	});

	it("on a slots box", () => {
		expectTypeOf<SupportsAutoHeight<typeof slotsBox>>().toEqualTypeOf<false>();
		expect(supportsAutoHeight(slotsBox)).toBe(false);
	});

	it("on a source box", () => {
		expectTypeOf<SupportsAutoHeight<typeof sourceBox>>().toEqualTypeOf<false>();
		expect(supportsAutoHeight(sourceBox)).toBe(false);
	});

	it("on a box holding no text", () => {
		expectTypeOf<
			SupportsAutoHeight<typeof textlessBox>
		>().toEqualTypeOf<false>();
		expect(supportsAutoHeight(textlessBox)).toBe(false);
	});

	it("on a body ellipse", () => {
		expectTypeOf<
			SupportsAutoHeight<typeof bodyEllipse>
		>().toEqualTypeOf<false>();
		expect(supportsAutoHeight(bodyEllipse)).toBe(false);
	});
});
