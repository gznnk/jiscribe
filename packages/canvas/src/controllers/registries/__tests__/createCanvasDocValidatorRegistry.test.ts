import { checkEmbeddedDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	REJECTED_CHECKED_DOC,
	checkedPlugin,
} from "../../__tests__/support/checkedPlugin";
import { createCanvasDocValidatorRegistry } from "../createCanvasDocValidatorRegistry";
import { readEnabledBuiltinObjectTypes } from "../readEnabledBuiltinObjectTypes";

const embeddedDocHolding = (object: Record<string, unknown>) => ({
	version: 1,
	root: [object],
});

const invalidEllipse = {
	id: "inner",
	type: "ellipse",
	x: 0,
	y: 0,
	width: "wide",
	height: 10,
};

describe("createCanvasDocValidatorRegistry", () => {
	it("runs a plugin's doc validator when the canvas has that plugin", () => {
		const registry = createCanvasDocValidatorRegistry({
			plugins: [checkedPlugin],
		});

		const result = checkEmbeddedDoc(
			embeddedDocHolding(REJECTED_CHECKED_DOC),
			registry,
			new Set(),
		);

		expect(result.kind).not.toBe("ok");
	});

	it("passes a plugin's type as an opaque object when the canvas lacks that plugin", () => {
		const registry = createCanvasDocValidatorRegistry(undefined);

		const result = checkEmbeddedDoc(
			embeddedDocHolding(REJECTED_CHECKED_DOC),
			registry,
			new Set(),
		);

		expect(result.kind).toBe("ok");
	});

	it("checks an enabled built-in and passes one objectTypes leaves out as an opaque object", () => {
		const allBuiltins = createCanvasDocValidatorRegistry(undefined);
		const rectOnly = createCanvasDocValidatorRegistry({
			objectTypes: ["rect"],
		});

		expect(
			checkEmbeddedDoc(
				embeddedDocHolding(invalidEllipse),
				allBuiltins,
				new Set(),
			).kind,
		).not.toBe("ok");
		expect(
			checkEmbeddedDoc(embeddedDocHolding(invalidEllipse), rectOnly, new Set())
				.kind,
		).toBe("ok");
	});
});

describe("readEnabledBuiltinObjectTypes", () => {
	it("gives every built-in when objectTypes is omitted", () => {
		const types = readEnabledBuiltinObjectTypes(undefined);

		expect(types).toContain("rect");
		expect(types).toContain("canvas");
	});

	it("keeps objectTypes' order and skips a name that is no built-in", () => {
		expect(
			readEnabledBuiltinObjectTypes({
				objectTypes: ["ellipse", "no-such-type", "rect"],
			}),
		).toEqual(["ellipse", "rect"]);
	});
});
