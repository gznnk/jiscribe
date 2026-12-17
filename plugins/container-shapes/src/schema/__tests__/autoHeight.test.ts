import { supportsAutoHeight } from "@jiscribe/canvas-sdk/doc";
import { describe, expect, expectTypeOf, it } from "vitest";

import { containerDocDefinition } from "../../doc";
import type { ContainerDoc } from "../ContainerDoc";

describe("container auto height", () => {
	it("is denied, its region being the title band rather than the body", () => {
		// Sizing the box from the title would leave the header alone and swallow
		// whatever the container frames, so the height stays the document's.
		expect(containerDocDefinition.features.autoHeight).toBe(false);
		expect(supportsAutoHeight(containerDocDefinition.features)).toBe(false);
	});

	it("keeps the height required in the doc type", () => {
		expectTypeOf<ContainerDoc["height"]>().toEqualTypeOf<number>();
	});
});
