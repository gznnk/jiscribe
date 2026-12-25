import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { resolveFileScreenKind } from "../resolveFileScreenKind";

const docOf = (...types: string[]): CanvasDoc => ({
	version: 1,
	root: types.map(
		(type) => ({ id: type, type, children: [] }) as unknown as ObjectDoc,
	),
});

describe("resolveFileScreenKind", () => {
	it("shows a page document as a page, any other as a canvas", () => {
		expect(resolveFileScreenKind(docOf("page"), undefined)).toBe("page");
		expect(resolveFileScreenKind(docOf("rect"), undefined)).toBe("canvas");
		expect(resolveFileScreenKind(docOf(), undefined)).toBe("canvas");
	});

	it("shows a page as a canvas to a host whose object types leave it out", () => {
		expect(resolveFileScreenKind(docOf("page"), ["rect", "page"])).toBe("page");
		expect(resolveFileScreenKind(docOf("page"), ["rect"])).toBe("canvas");
		expect(resolveFileScreenKind(docOf("page"), [])).toBe("canvas");
	});
});
