import { describe, it, expect } from "vitest";

import { readTransformFeatures } from "../../../model/objects/types/TransformFeatures";
import { validateTransformFields } from "../validateTransformFields";

const BOTH = readTransformFeatures({ transform: true });

// ─── validateTransformFields ──────────────────────────────────────

describe("validateTransformFields", () => {
	it("no errors when the transform fields are missing", () => {
		expect(validateTransformFields({}, "root", BOTH)).toEqual([]);
	});

	it("valid transform fields have no errors", () => {
		const o = { rotation: 45, flipX: false, flipY: true };
		expect(validateTransformFields(o, "root", BOTH)).toEqual([]);
	});

	it("lockAspectRatio true / false has no errors", () => {
		expect(
			validateTransformFields({ lockAspectRatio: true }, "root", BOTH),
		).toEqual([]);
		expect(
			validateTransformFields({ lockAspectRatio: false }, "root", BOTH),
		).toEqual([]);
	});

	it("errors when rotation is not a number", () => {
		const errors = validateTransformFields({ rotation: "45deg" }, "root", BOTH);
		expect(errors).toHaveLength(1);
		expect(errors[0].path).toBe("root.rotation");
	});

	it("errors when flipX is not a boolean", () => {
		const errors = validateTransformFields({ flipX: 1 }, "root", BOTH);
		expect(errors).toHaveLength(1);
		expect(errors[0].path).toBe("root.flipX");
	});

	it("errors when flipY is not a boolean", () => {
		const errors = validateTransformFields({ flipY: "true" }, "root", BOTH);
		expect(errors).toHaveLength(1);
		expect(errors[0].path).toBe("root.flipY");
	});

	it("errors when lockAspectRatio is not a boolean", () => {
		// A truthy string like "no" would otherwise read as "locked" at use.
		const errors = validateTransformFields(
			{ lockAspectRatio: "no" },
			"root",
			BOTH,
		);
		expect(errors).toHaveLength(1);
		expect(errors[0].path).toBe("root.lockAspectRatio");
	});

	it("rotation === 0 has no errors", () => {
		expect(validateTransformFields({ rotation: 0 }, "root", BOTH)).toEqual([]);
	});
});

describe("validateTransformFields per flag", () => {
	it("leaves a malformed rotation or flip alone without turnAndFlip, as fields the type does not know", () => {
		expect(
			validateTransformFields(
				{ rotation: "45deg", flipX: 1, flipY: "true" },
				"root",
				readTransformFeatures({ transform: { aspectLock: true } }),
			),
		).toEqual([]);
	});

	it("checks lockAspectRatio for aspectLock alone", () => {
		const errors = validateTransformFields(
			{ lockAspectRatio: "no" },
			"root",
			readTransformFeatures({ transform: { aspectLock: true } }),
		);
		expect(errors).toHaveLength(1);
		expect(errors[0].path).toBe("root.lockAspectRatio");
	});

	it("leaves a malformed lockAspectRatio alone without aspectLock", () => {
		const errors = validateTransformFields(
			{ lockAspectRatio: "no", flipX: 1 },
			"root",
			readTransformFeatures({ transform: { turnAndFlip: true } }),
		);
		expect(errors.map((error) => error.path)).toEqual(["root.flipX"]);
	});
});
