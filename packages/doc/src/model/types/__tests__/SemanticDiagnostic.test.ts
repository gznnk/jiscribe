import { describe, expect, it } from "vitest";

import { isLostOnSave } from "../SemanticDiagnostic";

describe("isLostOnSave", () => {
	it("is true for a warning that carries no mark", () => {
		expect(
			isLostOnSave({ path: "root[0].zz", message: "", severity: "warning" }),
		).toBe(true);
	});

	it("is false for a warning about content that is kept", () => {
		expect(
			isLostOnSave({
				path: "root[0].type",
				message: "",
				severity: "warning",
				keptOnSave: true,
			}),
		).toBe(false);
	});

	it("is false for an error, whose document is never saved", () => {
		expect(
			isLostOnSave({ path: "root[0].x", message: "", severity: "error" }),
		).toBe(false);
	});
});
