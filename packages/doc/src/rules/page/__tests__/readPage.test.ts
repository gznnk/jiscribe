import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { isPageDocument } from "../isPageDocument";
import { readPage } from "../readPage";

const object = (type: string, id: string): ObjectDoc =>
	({ id, type }) as ObjectDoc;

const file = (...root: ObjectDoc[]): CanvasDoc => ({ version: 1, root });

const page = object("page", "body");

describe("readPage", () => {
	it("hands back the one page itself, not a copy", () => {
		expect(readPage(file(page))).toBe(page);
	});

	it("is null for a drawing, an empty one included", () => {
		expect(readPage(file())).toBeNull();
		expect(readPage(file(object("rect", "r1")))).toBeNull();
		expect(readPage(file(object("note", "n1")))).toBeNull();
	});

	it("is null where the page is not alone, a file the parser refuses", () => {
		expect(readPage(file(page, object("rect", "r1")))).toBeNull();
		expect(readPage(file(object("rect", "r1"), page))).toBeNull();
	});
});

describe("isPageDocument", () => {
	it("tells a document of text from a drawing", () => {
		expect(isPageDocument(file(page))).toBe(true);
		expect(isPageDocument(file())).toBe(false);
		expect(isPageDocument(file(object("rect", "r1")))).toBe(false);
		expect(isPageDocument(file(page, object("rect", "r1")))).toBe(false);
	});
});
