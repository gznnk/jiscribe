import { checkNestedDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	REJECTED_CHECKED_DOC,
	checkedPlugin,
} from "../../__tests__/support/checkedPlugin";
import type { CanvasCapabilities } from "../CanvasRegistries";
import { createCanvasDocValidatorRegistry } from "../createCanvasDocValidatorRegistry";
import { readEnabledBuiltinObjectTypes } from "../readEnabledBuiltinObjectTypes";

const nestedDocHolding = (object: Record<string, unknown>) => ({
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

		const result = checkNestedDoc(
			nestedDocHolding(REJECTED_CHECKED_DOC),
			registry,
			new Set(),
		);

		expect(result.kind).not.toBe("ok");
	});

	it("passes a plugin's type as an opaque object when the canvas lacks that plugin", () => {
		const registry = createCanvasDocValidatorRegistry(undefined);

		const result = checkNestedDoc(
			nestedDocHolding(REJECTED_CHECKED_DOC),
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
			checkNestedDoc(nestedDocHolding(invalidEllipse), allBuiltins, new Set())
				.kind,
		).not.toBe("ok");
		expect(
			checkNestedDoc(nestedDocHolding(invalidEllipse), rectOnly, new Set())
				.kind,
		).toBe("ok");
	});

	it.each<[string, CanvasCapabilities | undefined]>([
		["has the full set", undefined],
		["enables some types alone", { objectTypes: ["rect"] }],
		["names them", { objectTypes: ["rect", "page", "paragraph"] }],
	])(
		"knows the types of a page document, which no nested document may hold, when the canvas %s",
		(_, capabilities) => {
			const registry = createCanvasDocValidatorRegistry(capabilities);

			for (const object of [
				{ id: "body", type: "page", children: [] },
				{ id: "p1", type: "paragraph", text: "a" },
			]) {
				expect(
					checkNestedDoc(nestedDocHolding(object), registry, new Set()).kind,
				).toBe("structure-error");
			}
		},
	);
});

describe("readEnabledBuiltinObjectTypes", () => {
	it("gives every built-in when objectTypes is omitted", () => {
		const types = readEnabledBuiltinObjectTypes(undefined);

		expect(types).toContain("rect");
		expect(types).toContain("canvas");
	});

	it("leaves the types of a page document out, named by objectTypes or not", () => {
		const everyType = readEnabledBuiltinObjectTypes(undefined);
		expect(everyType).not.toContain("page");
		expect(everyType).not.toContain("paragraph");
		expect(
			readEnabledBuiltinObjectTypes({
				objectTypes: ["page", "rect", "paragraph"],
			}),
		).toEqual(["rect"]);
	});

	it("keeps objectTypes' order and skips a name that is no built-in", () => {
		expect(
			readEnabledBuiltinObjectTypes({
				objectTypes: ["ellipse", "no-such-type", "rect"],
			}),
		).toEqual(["ellipse", "rect"]);
	});
});
