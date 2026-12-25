import { describe, it, expect } from "vitest";

import { ARROW_STYLE_KEYS } from "../../../model/objects/base/ArrowStyleDoc";
import { FILL_STYLE_KEYS } from "../../../model/objects/base/FillStyleDoc";
import { RADIUS_STYLE_KEYS } from "../../../model/objects/base/RadiusStyleDoc";
import { STROKE_STYLE_KEYS } from "../../../model/objects/base/StrokeStyleDoc";
import { TEXT_RUN_STYLE_KEYS } from "../../../model/objects/types/text/TextRunMarks";
import { TEXT_SLOT_STYLE_KEYS } from "../../../model/objects/types/text/TextSlot";
import type { SemanticDiagnostic } from "../../../model/types/SemanticDiagnostic";
import {
	validateArrowFields,
	validateFillStyleFields,
	validateRadiusStyleFields,
	validateStrokeStyleFields,
} from "../../fieldGroups/validateStyleFields";
import {
	validateTextRunStyleFields,
	validateTextSlotStyleFields,
	validateTextStyleFields,
} from "../../fieldGroups/validateTextFields";
import {
	integerRangeValidator,
	validateOptionalNumber,
	validateRequiredNumber,
} from "../fieldValidators";

// The tables themselves stay private to their group's module, so each is
// exercised through the entry point that runs it through `validateFields`.

/** One style group's doc-side entry point, which is how its table is reached. */
type GroupValidator = (
	o: Record<string, unknown>,
	path: string,
) => SemanticDiagnostic[];

const fieldTables: [string, GroupValidator, readonly string[]][] = [
	["stroke", validateStrokeStyleFields, STROKE_STYLE_KEYS],
	["fill", validateFillStyleFields, FILL_STYLE_KEYS],
	["radius", validateRadiusStyleFields, RADIUS_STYLE_KEYS],
	["arrow", validateArrowFields, ARROW_STYLE_KEYS],
	["text run", validateTextRunStyleFields, TEXT_RUN_STYLE_KEYS],
	["slot text", validateTextSlotStyleFields, TEXT_SLOT_STYLE_KEYS],
];

// Each table is keyed by `Record<keyof <the group's type>, …>`, so a group that
// gains a field the table misses fails to compile. What the type cannot state is
// the iteration order, which is the order the diagnostics come out in.
describe("validation driven by the field tables", () => {
	it.each(fieldTables)(
		"the %s table reports every key of the group, in their declared order",
		(_group, validate, keys) => {
			// null is admissible under none of the field validators, so every key
			// reports exactly once.
			const o = Object.fromEntries(keys.map((key) => [key, null]));
			expect(validate(o, "root").map((e) => e.path)).toEqual(
				keys.map((key) => `root.${key}`),
			);
		},
	);

	it.each(fieldTables)(
		"the %s table reads an explicitly undefined field as unspecified, like an absent one",
		(_group, validate, keys) => {
			const o = Object.fromEntries(keys.map((key) => [key, undefined]));
			expect(validate(o, "root")).toEqual([]);
		},
	);

	it("names the CSS property in the diagnostic of an inlined string", () => {
		expect(
			validateTextStyleFields({ fontFamily: "Arial; } body {" }, "root")[0]
				.message,
		).toBe("must be a safe CSS font-family value");
	});

	it("marks only the CSS-safety checks as beyond the JSON schema", () => {
		expect(
			validateStrokeStyleFields({ stroke: "red; } body {" }, "root")[0]
				.beyondSchema,
		).toBe(true);
		expect(
			validateStrokeStyleFields({ strokeWidth: -1 }, "root")[0].beyondSchema,
		).toBeUndefined();
		expect(
			validateStrokeStyleFields({ strokeDashType: "double" }, "root")[0]
				.beyondSchema,
		).toBeUndefined();
	});
});

// ─── validateRequiredNumber ───────────────────────────────────────

describe("validateRequiredNumber", () => {
	it("no errors for a number", () => {
		expect(validateRequiredNumber({ w: 5 }, "root", "w")).toEqual([]);
	});

	it("errors for non-numbers (including missing)", () => {
		expect(validateRequiredNumber({}, "root", "w")).toEqual([
			{ path: "root.w", message: "must be a number", severity: "error" },
		]);
		expect(
			validateRequiredNumber({ w: "5" }, "root", "w")[0].message,
		).toContain("must be a number");
	});

	it("with min set, below the bound errors and the boundary has no errors", () => {
		expect(
			validateRequiredNumber({ w: -1 }, "root", "w", 0)[0].message,
		).toContain(">= 0");
		expect(validateRequiredNumber({ w: 0 }, "root", "w", 0)).toEqual([]);
		expect(
			validateRequiredNumber({ w: 0 }, "root", "w", 1)[0].message,
		).toContain(">= 1");
		expect(validateRequiredNumber({ w: 1 }, "root", "w", 1)).toEqual([]);
	});
});

describe("validateOptionalNumber", () => {
	it("no errors for a field that is absent or undefined", () => {
		expect(validateOptionalNumber({}, "root", "w", 0)).toEqual([]);
		expect(validateOptionalNumber({ w: undefined }, "root", "w", 0)).toEqual(
			[],
		);
	});

	it("checks a written value like a required one", () => {
		expect(validateOptionalNumber({ w: 0 }, "root", "w", 0)).toEqual([]);
		expect(validateOptionalNumber({ w: null }, "root", "w")).toEqual([
			{ path: "root.w", message: "must be a number", severity: "error" },
		]);
		expect(validateOptionalNumber({ w: -1 }, "root", "w", 0)).toEqual([
			{ path: "root.w", message: "must be >= 0", severity: "error" },
		]);
	});
});

describe("integerRangeValidator", () => {
	const validate = integerRangeValidator(0, 8);

	it("takes the whole numbers of the range, both ends included", () => {
		expect(validate(0, "root.level")).toEqual([]);
		expect(validate(3, "root.level")).toEqual([]);
		expect(validate(8, "root.level")).toEqual([]);
	});

	it.each([-1, 9, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "3", null])(
		"refuses %s with one diagnostic naming both ends",
		(value) => {
			expect(validate(value, "root.level")).toEqual([
				{
					path: "root.level",
					message: "must be an integer between 0 and 8",
					severity: "error",
				},
			]);
		},
	);
});
