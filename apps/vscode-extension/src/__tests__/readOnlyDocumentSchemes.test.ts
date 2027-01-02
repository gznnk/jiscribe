import { describe, expect, it } from "vitest";

import { isReadOnlyDocumentScheme } from "../readOnlyDocumentSchemes";

describe("isReadOnlyDocumentScheme", () => {
	it("recognises the schemes of diff sides and source-control views", () => {
		expect(isReadOnlyDocumentScheme("git")).toBe(true);
		expect(isReadOnlyDocumentScheme("gitlens")).toBe(true);
		expect(isReadOnlyDocumentScheme("vscode-scm")).toBe(true);
	});

	it("leaves files and virtual workspaces editable", () => {
		expect(isReadOnlyDocumentScheme("file")).toBe(false);
		expect(isReadOnlyDocumentScheme("untitled")).toBe(false);
		expect(isReadOnlyDocumentScheme("vscode-vfs")).toBe(false);
		expect(isReadOnlyDocumentScheme("vscode-remote")).toBe(false);
	});
});
