import type { CanvasDoc } from "@jiscribe/canvas";
import type { CanvasParseResult } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { JiscribeDocType } from "../../types/messages";
import {
	applyParseResult as foldParseResult,
	initialDocViewState,
	type DocViewState,
} from "../docViewState";
import { noLossyContent } from "../lossyContent";

/** The fold for a document that can be edited. */
const applyParseResult = (prev: DocViewState, result: CanvasParseResult) =>
	foldParseResult(prev, result, { docType: "json", isReadOnlyDocument: false });

const doc = (id: string): CanvasDoc =>
	({ version: "1.0", objects: [{ id, type: "rect" }] }) as unknown as CanvasDoc;

const loaded = applyParseResult(initialDocViewState, {
	kind: "ok",
	doc: doc("a"),
	warnings: [],
});

describe("applyParseResult", () => {
	it("adopts the parsed doc on success", () => {
		expect(loaded).toEqual({
			doc: doc("a"),
			error: null,
			isPageInPicture: false,
			lossyContent: noLossyContent,
		});
	});

	it("clears a standing error once the text parses again", () => {
		const broken = applyParseResult(loaded, {
			kind: "syntax-error",
			message: "Unexpected end of JSON input",
		});
		const recovered = applyParseResult(broken, {
			kind: "ok",
			doc: doc("b"),
			warnings: [],
		});
		expect(recovered).toEqual({
			doc: doc("b"),
			error: null,
			isPageInPicture: false,
			lossyContent: noLossyContent,
		});
	});

	// The point of #136: the canvas must stay mounted on the last valid doc while
	// the editor holds broken text, so it is not rebuilt (and the viewport lost)
	// on every recovery.
	it.each<[string, CanvasParseResult]>([
		["syntax-error", { kind: "syntax-error", message: "bad" }],
		["internal-error", { kind: "internal-error", message: "boom" }],
		["structure-error", { kind: "structure-error", diagnostics: [] }],
		["semantic-error", { kind: "semantic-error", diagnostics: [] }],
	])("keeps the last valid doc on a %s", (_kind, result) => {
		const next = applyParseResult(loaded, result);
		expect(next.doc).toBe(loaded.doc);
		expect(next.error).not.toBeNull();
	});

	it("reports a parse failure with the parser's message", () => {
		const next = applyParseResult(loaded, {
			kind: "syntax-error",
			message: "Unexpected token }",
		});
		expect(next.error).toEqual({
			kind: "parse",
			message: "Unexpected token }",
		});
	});

	it("reports a structure or semantic failure as a validation error", () => {
		const next = applyParseResult(loaded, {
			kind: "semantic-error",
			diagnostics: [],
		});
		expect(next.error).toEqual({ kind: "validation" });
	});

	// Every keystroke on broken text re-parses; an unchanged error must not
	// produce a new state object, or the mounted canvas re-renders for nothing.
	it("returns the same state object while the error is unchanged", () => {
		const broken = applyParseResult(loaded, {
			kind: "syntax-error",
			message: "same",
		});
		expect(
			applyParseResult(broken, { kind: "syntax-error", message: "same" }),
		).toBe(broken);
		expect(
			applyParseResult(broken, { kind: "syntax-error", message: "other" }),
		).not.toBe(broken);
		expect(
			applyParseResult(broken, { kind: "structure-error", diagnostics: [] }),
		).not.toBe(broken);
	});

	describe("lossyContent", () => {
		const withUnknownKeys = (...keys: string[]): CanvasParseResult => ({
			kind: "ok",
			doc: doc("a"),
			warnings: keys.map((key) => ({
				path: key,
				message: "dropped",
				severity: "warning",
			})),
		});
		const lossy = applyParseResult(loaded, withUnknownKeys("zz"));

		it("lists what an edit would lose", () => {
			expect(lossy.lossyContent).toEqual({
				count: 1,
				details: ["zz: dropped"],
			});
		});

		// The notice is shown anew whenever the object changes, a closed one included.
		it("keeps the object while the content is the same", () => {
			const same = applyParseResult(lossy, withUnknownKeys("zz"));
			expect(same.lossyContent).toBe(lossy.lossyContent);
			const other = applyParseResult(lossy, withUnknownKeys("yy"));
			expect(other.lossyContent.details).toEqual(["yy: dropped"]);
		});

		it("keeps the object over broken text, so a closed notice stays closed", () => {
			const broken = applyParseResult(lossy, {
				kind: "syntax-error",
				message: "bad",
			});
			expect(broken.lossyContent).toBe(lossy.lossyContent);
			expect(applyParseResult(broken, withUnknownKeys("zz")).lossyContent).toBe(
				lossy.lossyContent,
			);
		});

		it("is none once the text no longer holds any", () => {
			expect(
				applyParseResult(lossy, withUnknownKeys()).lossyContent.count,
			).toBe(0);
		});

		it("is none for a read-only document", () => {
			expect(
				foldParseResult(initialDocViewState, withUnknownKeys("zz"), {
					docType: "json",
					isReadOnlyDocument: true,
				}).lossyContent.count,
			).toBe(0);
		});
	});

	describe("isPageInPicture", () => {
		const withWarning = (parsedDoc: CanvasDoc): CanvasParseResult => ({
			kind: "ok",
			doc: parsedDoc,
			warnings: [{ path: "zz", message: "dropped", severity: "warning" }],
		});
		const page = (id: string) =>
			withWarning({ version: 1, root: [{ id, type: "page" }] });
		const drawing = withWarning({ version: 1, root: [] });
		const foldIn = (
			docType: JiscribeDocType,
			prev: DocViewState,
			result: CanvasParseResult,
		) => foldParseResult(prev, result, { docType, isReadOnlyDocument: false });

		it.each(["png", "svg"] as const)(
			"is so for a page in a %s, of which no edit loses anything",
			(docType) => {
				const view = foldIn(docType, initialDocViewState, page("p"));
				expect(view.isPageInPicture).toBe(true);
				expect(view.lossyContent.count).toBe(0);
			},
		);

		it("is not so for a page in a file of its own", () => {
			const view = foldIn("json", initialDocViewState, page("p"));
			expect(view.isPageInPicture).toBe(false);
			expect(view.lossyContent.count).toBe(1);
		});

		it("follows the picture from a drawing to a page and back, the lossy content with it", () => {
			const views = [drawing, page("p"), drawing].reduce<DocViewState[]>(
				(seen, result) => [
					...seen,
					foldIn("png", seen.at(-1) ?? initialDocViewState, result),
				],
				[],
			);
			expect(views.map((view) => view.isPageInPicture)).toEqual([
				false,
				true,
				false,
			]);
			expect(views.map((view) => view.lossyContent.count)).toEqual([1, 0, 1]);
		});

		it("stays with the page on screen while the text is broken", () => {
			const broken = foldIn(
				"png",
				foldIn("png", initialDocViewState, page("p")),
				{
					kind: "syntax-error",
					message: "bad",
				},
			);
			expect(broken.isPageInPicture).toBe(true);
		});

		it("is so for a page that comes after a missing source", () => {
			// What the Webview starts over from when a picture has no source.
			expect(initialDocViewState.isPageInPicture).toBe(false);
			expect(
				foldIn("svg", initialDocViewState, page("p")).isPageInPicture,
			).toBe(true);
		});
	});
});
