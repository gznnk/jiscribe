import { supportsAutoHeight } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { standardObjectDocDefinitions } from "../doc";

/**
 * A box holding one body of text may leave its height out unless its features
 * deny it (`autoHeight: false`). The denial sits on the features alone, so a
 * type losing it would start accepting height-less documents without a compile
 * error anywhere; this pins which shipped types carry it.
 */
describe("the standard set's auto-height denials", () => {
	it("are the container's alone", () => {
		const denied = [...standardObjectDocDefinitions]
			.filter(
				([, definition]) =>
					definition.features.geometry === "rect" &&
					definition.features.text === "body" &&
					!supportsAutoHeight(definition.features),
			)
			.map(([type]) => type);

		expect(denied).toEqual(["container"]);
	});
});
