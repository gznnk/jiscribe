import { describe, expect, it } from "vitest";

import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
	twoConnectedRects,
	twoRects,
} from "./support/docFixtures";
import {
	captionedDefinition,
	cardDefinition,
	cellGridDefinition,
	sourceBodyDefinition,
} from "./support/pluginFixtures";
import { createFrameObjectFactory } from "../../definitions/factories/createFrameObjectFactory";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { createDocOps } from "../createDocOps";
import { DocOperationError, TextKeptInOwnFieldsError } from "../errors";
import type { SetInlineTextStyleEntry } from "../text";

describe("setText", () => {
	it("rewrites a single-body shape's text", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "yes" });

		docOps.setText(doc, "rect-1", "yes (2FA off)");

		expect(readObject(doc, "rect-1").text).toBe("yes (2FA off)");
		expectValid(doc);
	});

	// An empty body is spelled as no `text` at all, as the canvas saves it
	// (mapTextStateToDoc); a styled body emptied leaves runs holding no character.
	it.each([
		["plain", "kept"],
		["styled", [{ text: "kept", bold: true }]],
	])(
		"drops the text field of a %s body set to empty, keeping the body's typography",
		(_label, body) => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 0, y: 0, fontSize: 20 });
			readObject(doc, "rect-1").text = body;

			docOps.setTexts(doc, [{ id: "rect-1", text: "" }]);

			expect("text" in readObject(doc, "rect-1")).toBe(false);
			expect(readObject(doc, "rect-1").fontSize).toBe(20);
			expectValid(doc);
		},
	);

	it("labels a connector, and drops the label when set to empty", () => {
		const doc = twoConnectedRects();

		docOps.setText(doc, "connector-1", "on failure");
		expect(readObject(doc, "connector-1").label).toEqual({
			text: "on failure",
		});
		expectValid(doc);

		docOps.setText(doc, "connector-1", "");
		expect(readObject(doc, "connector-1").label).toBeUndefined();
	});

	it("refuses a type that holds no text", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		docOps.addObject(doc, "rect", { x: 200, y: 0 });
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(() => docOps.setText(doc, groupId, "nope")).toThrow(
			DocOperationError,
		);
	});

	it("styles the stretch of text named by what it holds", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "Payment failed" });

		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "failed",
			fontColor: "#d32f2f",
			fontWeight: "bold",
		});

		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "Payment " },
			{ text: "failed", fontColor: "#d32f2f", fontWeight: "bold" },
		]);
		expectValid(doc);
	});

	it("styles every occurrence, or the one asked for", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "a b a" });

		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "a",
			fontWeight: "bold",
		});
		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "a", fontWeight: "bold" },
			{ text: " b " },
			{ text: "a", fontWeight: "bold" },
		]);

		const single = emptyDoc();
		docOps.addObject(single, "rect", { x: 0, y: 0, text: "a b a" });
		docOps.setInlineTextStyle(single, "rect-1", {
			match: "a",
			occurrence: 2,
			fontWeight: "bold",
		});
		expect(readObject(single, "rect-1").text).toEqual([
			{ text: "a b " },
			{ text: "a", fontWeight: "bold" },
		]);
	});

	it("refuses a stretch that does not occur, or an occurrence past the last", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "Payment failed" });

		expect(() =>
			docOps.setInlineTextStyle(doc, "rect-1", {
				match: "missing",
				fontWeight: "bold",
			}),
		).toThrow(DocOperationError);
		expect(() =>
			docOps.setInlineTextStyle(doc, "rect-1", {
				match: "failed",
				occurrence: 2,
				fontWeight: "bold",
			}),
		).toThrow(DocOperationError);
		// The failed calls left the text exactly as it was.
		expect(readObject(doc, "rect-1").text).toBe("Payment failed");
	});

	it("styles a stretch of a connector's label in runs", () => {
		const doc = twoConnectedRects();
		docOps.setText(doc, "connector-1", "on failure");

		docOps.setInlineTextStyle(doc, "connector-1", {
			match: "failure",
			fontWeight: "bold",
			slot: "label",
		});

		expect(readObject(doc, "connector-1").label).toEqual({
			text: [{ text: "on " }, { text: "failure", fontWeight: "bold" }],
		});
		expectValid(doc);
	});

	it("refuses a connector carrying no label as such, not as a missing stretch", () => {
		const doc = twoConnectedRects();
		readObject(doc, "connector-1").label = { text: [{ text: "" }] };

		expect(() =>
			docOps.setInlineTextStyle(doc, "connector-1", {
				match: "failure",
				fontWeight: "bold",
			}),
		).toThrow(
			"connector-1 is a connector carrying no label, so there is no text to style: give it one with setText first",
		);
	});

	it("refuses a slot other than the label on a connector, in every text op", () => {
		const doc = twoConnectedRects();
		docOps.setText(doc, "connector-1", "on failure");
		const message = (action: string) =>
			`connector-1 is a connector, whose only text is its label: omit slot or pass "label" to ${action} it`;

		expect(() =>
			docOps.setInlineTextStyle(doc, "connector-1", {
				match: "failure",
				fontWeight: "bold",
				slot: "body",
			}),
		).toThrow(message("style"));
		expect(() => docOps.setText(doc, "connector-1", "x", "body")).toThrow(
			message("write"),
		);
		expect(() =>
			docOps.setTexts(doc, [{ id: "connector-1", text: "x", slot: "body" }]),
		).toThrow(message("write"));
		expect(() => docOps.getText(doc, "connector-1", "body")).toThrow(
			message("read"),
		);
		expect(readObject(doc, "connector-1").label).toEqual({
			text: "on failure",
		});
	});

	it("keeps the styling of the characters a rewrite of a connector's label leaves in place", () => {
		const doc = twoConnectedRects();
		readObject(doc, "connector-1").label = {
			text: [{ text: "on " }, { text: "failure", fontWeight: "bold" }],
			position: 0.25,
		};

		docOps.setText(doc, "connector-1", "on failure!", "label");

		expect(readObject(doc, "connector-1").label).toEqual({
			text: [{ text: "on " }, { text: "failure!", fontWeight: "bold" }],
			position: 0.25,
		});
	});

	it("keeps the styling of the characters a rewrite leaves in place", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		const rect = readObject(doc, "rect-1");
		rect.text = [{ text: "yes" }, { text: " (2FA)", fontWeight: "bold" }];

		docOps.setText(doc, "rect-1", "yes (2FA off)");

		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "yes" },
			{ text: " (2FA off)", fontWeight: "bold" },
		]);
		expectValid(doc);
	});

	it("keeps the styling of a caption's characters a rewrite leaves in place", () => {
		const captionOps = createDocOps({
			plugins: [
				{ id: "caption-plugin", objects: { captioned: captionedDefinition } },
			],
		});
		const doc = emptyDoc();
		captionOps.addObject(doc, "captioned", { x: 0, y: 0 });
		readObject(doc, "captioned-1").text = [
			{ text: "Web" },
			{ text: " (old)", fontWeight: "bold" },
		];

		captionOps.setText(doc, "captioned-1", "Web (new)");

		expect(readObject(doc, "captioned-1").text).toEqual([
			{ text: "Web" },
			{ text: " (new)", fontWeight: "bold" },
		]);
	});
});

describe("setText on a slotted type", () => {
	const slotOps = createDocOps({
		plugins: [{ id: "slot-plugin", objects: { "slot-card": cardDefinition } }],
	});
	const slottedDoc = (): CanvasDoc => ({
		version: 1,
		root: [
			{
				id: "card-1",
				type: "slot-card",
				x: 0,
				y: 0,
				width: 180,
				height: 90,
				text: {
					name: { text: "User" },
					attributes: { text: ["id", "email"] },
				},
			} as unknown as ObjectDoc,
		],
	});

	it("writes a string slot as it is and a rows slot one line per row", () => {
		const doc = slottedDoc();

		slotOps.setText(doc, "card-1", "Account", "name");
		slotOps.setText(doc, "card-1", "id\nemail\nrole", "attributes");

		expect(readObject(doc, "card-1").text).toEqual({
			name: { text: "Account" },
			attributes: { text: ["id", "email", "role"] },
		});
	});

	it('empties a rows slot to [] (not [""]) and a string slot to ""', () => {
		const doc = slottedDoc();

		slotOps.setText(doc, "card-1", "", "name");
		slotOps.setText(doc, "card-1", "", "attributes");

		expect(readObject(doc, "card-1").text).toEqual({
			name: { text: "" },
			attributes: { text: [] },
		});
	});

	it("carries a row's styling over to the characters a rewrite kept", () => {
		const doc = slottedDoc();
		const slots = readObject(doc, "card-1").text as Record<
			string,
			{ text: unknown }
		>;
		slots.attributes.text = ["id", [{ text: "email", fontWeight: "bold" }]];

		slotOps.setText(doc, "card-1", "id\nemail2\nrole", "attributes");

		expect(slots.attributes.text).toEqual([
			"id",
			[{ text: "email2", fontWeight: "bold" }],
			[{ text: "role", fontWeight: "bold" }],
		]);
	});

	it("rewrites a slot whose content is neither a body nor rows as one body", () => {
		const doc = slottedDoc();
		const slots = readObject(doc, "card-1").text as Record<
			string,
			{ text: unknown }
		>;
		slots.name.text = 42;

		slotOps.setText(doc, "card-1", "a\nb", "name");

		expect(slots.name.text).toBe("a\nb");
	});

	it("names the available slots when the slot is missing or unknown", () => {
		const doc = slottedDoc();

		expect(() => slotOps.setText(doc, "card-1", "x")).toThrow(
			/name \/ attributes/,
		);
		expect(() => slotOps.setText(doc, "card-1", "x", "operations")).toThrow(
			/name \/ attributes/,
		);
	});

	it("styles every slot at once", () => {
		const doc = slottedDoc();

		slotOps.setStyle(doc, ["card-1"], { fontSize: 18 });

		expect(readObject(doc, "card-1").text).toMatchObject({
			name: { fontSize: 18 },
			attributes: { fontSize: 18 },
		});
	});

	it("wins over the ranges a property was set on inside a row", () => {
		const doc = slottedDoc();
		const slots = readObject(doc, "card-1").text as Record<
			string,
			Record<string, unknown>
		>;
		slots.attributes.text = ["id", [{ text: "email", fontWeight: "bold" }]];

		slotOps.setStyle(doc, ["card-1"], { fontWeight: "normal" });

		// The row's override is gone, so the slot's value shows on it; the row
		// collapses back to a plain string once nothing is styled on its own.
		expect(readObject(doc, "card-1").text).toEqual({
			name: { text: "User", fontWeight: "normal" },
			attributes: { text: ["id", "email"], fontWeight: "normal" },
		});
	});

	it("keeps two objects created from the same defaults independent", () => {
		const factoryOps = createDocOps({
			plugins: [
				{
					id: "slot-factory-plugin",
					objects: {
						"slot-card": {
							...cardDefinition,
							factory: createFrameObjectFactory({
								type: "slot-card",
								width: 180,
								height: 90,
								text: {
									name: { text: "" },
									attributes: { text: [] as string[] },
								},
							}),
						},
					},
				},
			],
		});
		const doc = emptyDoc();
		const firstId = factoryOps.addObject(doc, "slot-card", { x: 0, y: 0 });
		const secondId = factoryOps.addObject(doc, "slot-card", { x: 300, y: 0 });

		factoryOps.setText(doc, firstId, "User", "name");
		factoryOps.setStyle(doc, [firstId], { fontSize: 18 });

		expect(readObject(doc, secondId).text).toEqual({
			name: { text: "" },
			attributes: { text: [] },
		});
	});
});

describe("getText", () => {
	const slotOps = createDocOps({
		plugins: [{ id: "slot-plugin", objects: { "slot-card": cardDefinition } }],
	});
	/** One `slot-card`, with the slots the argument names. */
	const cardDoc = (slots: Record<string, unknown>): CanvasDoc => ({
		version: 1,
		root: [
			{
				id: "card-1",
				type: "slot-card",
				x: 0,
				y: 0,
				width: 180,
				height: 90,
				text: slots,
			} as unknown as ObjectDoc,
		],
	});

	it("reads a single-body shape's text back as setText took it", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		docOps.setText(doc, "rect-1", "yes (2FA off)");

		expect(docOps.getText(doc, "rect-1")).toBe("yes (2FA off)");
	});

	it("drops the styling of a body styled in parts", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "Payment failed" });
		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "failed",
			fontWeight: "bold",
		});

		expect(docOps.getText(doc, "rect-1")).toBe("Payment failed");
	});

	it("reads a connector's label, and empty for one carrying none", () => {
		const doc = twoConnectedRects();
		expect(docOps.getText(doc, "connector-1")).toBe("");

		docOps.setText(doc, "connector-1", "on failure");
		expect(docOps.getText(doc, "connector-1")).toBe("on failure");

		readObject(doc, "connector-1").label = {
			text: [{ text: "on " }, { text: "failure", fontWeight: "bold" }],
		};
		expect(docOps.getText(doc, "connector-1", "label")).toBe("on failure");
	});

	it("reads a named slot, rows joined one per line", () => {
		const doc = cardDoc({
			name: { text: "User" },
			attributes: { text: ["id", "email"] },
		});

		expect(slotOps.getText(doc, "card-1", "name")).toBe("User");
		expect(slotOps.getText(doc, "card-1", "attributes")).toBe("id\nemail");
	});

	it("takes the only slot when none is named, and names them all when there are two", () => {
		expect(slotOps.getText(cardDoc({ name: { text: "User" } }), "card-1")).toBe(
			"User",
		);
		expect(() =>
			slotOps.getText(
				cardDoc({ name: { text: "User" }, attributes: { text: [] } }),
				"card-1",
			),
		).toThrow(/name \/ attributes/);
	});

	it("refuses a type that holds no text", () => {
		const doc = twoRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(() => docOps.getText(doc, groupId)).toThrow(DocOperationError);
	});

	it("throws DocOperationError for an id the doc does not hold", () => {
		expect(() => docOps.getText(twoRects(), "nope")).toThrow(DocOperationError);
	});
});

describe("setTexts", () => {
	it("writes every entry, a connector label included", () => {
		const doc = twoConnectedRects();

		docOps.setTexts(doc, [
			{ id: "rect-1", text: "start" },
			{ id: "rect-2", text: "end" },
			{ id: "connector-1", text: "on failure" },
		]);

		expect(readObject(doc, "rect-1").text).toBe("start");
		expect(readObject(doc, "rect-2").text).toBe("end");
		expect(readObject(doc, "connector-1").label).toEqual({
			text: "on failure",
		});
		expectValid(doc);
	});

	it("lets the last entry for a repeated id win", () => {
		const doc = twoRects();

		docOps.setTexts(doc, [
			{ id: "rect-1", text: "first" },
			{ id: "rect-1", text: "second" },
		]);

		expect(readObject(doc, "rect-1").text).toBe("second");
	});

	it("leaves the doc untouched when a later entry is bad", () => {
		const doc = twoConnectedRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setTexts(doc, [
				{ id: "rect-1", text: "start" },
				{ id: "rect-9", text: "end" },
			]),
		).toThrow(
			"entries[1] (rect-9): object not found: rect-9 — the document was left unchanged",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is a no-op for an empty array", () => {
		const doc = twoConnectedRects();
		const before = JSON.stringify(doc);

		docOps.setTexts(doc, []);

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("matches setText for a single entry", () => {
		const singleDoc = twoConnectedRects();
		docOps.setText(singleDoc, "connector-1", "on failure");

		const batchDoc = twoConnectedRects();
		docOps.setTexts(batchDoc, [{ id: "connector-1", text: "on failure" }]);

		expect(JSON.stringify(batchDoc)).toBe(JSON.stringify(singleDoc));
	});
});

describe("setInlineTextStyles", () => {
	/** Two rects carrying the text the stretches below are matched against. */
	const twoLabelledRects = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "Payment failed" });
		docOps.addObject(doc, "rect", { x: 300, y: 0, text: "Retry later" });
		return doc;
	};

	it("styles a stretch on each object", () => {
		const doc = twoLabelledRects();

		docOps.setInlineTextStyles(doc, [
			{ id: "rect-1", match: "failed", fontWeight: "bold" },
			{ id: "rect-2", match: "Retry", fontColor: "#1976d2" },
		]);

		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "Payment " },
			{ text: "failed", fontWeight: "bold" },
		]);
		expect(readObject(doc, "rect-2").text).toEqual([
			{ text: "Retry", fontColor: "#1976d2" },
			{ text: " later" },
		]);
		expectValid(doc);
	});

	// A repeated id is the way two stretches of one text get styled, so the entries stack
	// rather than the last one replacing what came before it.
	it("stacks two stretches of one text", () => {
		const doc = twoLabelledRects();

		docOps.setInlineTextStyles(doc, [
			{ id: "rect-1", match: "Payment", fontWeight: "bold" },
			{ id: "rect-1", match: "failed", fontColor: "#d32f2f" },
		]);

		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "Payment", fontWeight: "bold" },
			{ text: " " },
			{ text: "failed", fontColor: "#d32f2f" },
		]);
		expectValid(doc);
	});

	it("leaves the doc untouched when one match does not occur", () => {
		const doc = twoLabelledRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setInlineTextStyles(doc, [
				{ id: "rect-1", match: "failed", fontWeight: "bold" },
				{ id: "rect-2", match: "missing", fontWeight: "bold" },
			]),
		).toThrow(
			'entries[1] (rect-2): rect-2 does not contain "missing" — the document was left unchanged',
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is a no-op for an empty array", () => {
		const doc = twoLabelledRects();
		const before = JSON.stringify(doc);

		docOps.setInlineTextStyles(doc, []);

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("matches setInlineTextStyle for a single entry", () => {
		const singleDoc = twoLabelledRects();
		docOps.setInlineTextStyle(singleDoc, "rect-1", {
			match: "failed",
			fontWeight: "bold",
		});

		const batchDoc = twoLabelledRects();
		docOps.setInlineTextStyles(batchDoc, [
			{ id: "rect-1", match: "failed", fontWeight: "bold" },
		]);

		expect(JSON.stringify(batchDoc)).toBe(JSON.stringify(singleDoc));
	});
});

describe("setInlineTextStyles: the marks", () => {
	const labelledRect = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, text: "see docs" });
		return doc;
	};

	it("sets each mark on the stretch, and null takes it off", () => {
		const doc = labelledRect();

		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "docs",
			link: "https://example.com",
			highlight: "yellow",
			code: true,
		});
		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "see " },
			{
				text: "docs",
				link: "https://example.com",
				highlight: "yellow",
				code: true,
			},
		]);
		expectValid(doc);

		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "docs",
			link: null,
			code: null,
		});
		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "see " },
			{ text: "docs", highlight: "yellow" },
		]);

		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "docs",
			highlight: null,
		});
		expect(readObject(doc, "rect-1").text).toBe("see docs");
		expectValid(doc);
	});

	it("keeps the marks when the whole text is styled afterwards", () => {
		const doc = labelledRect();
		docOps.setInlineTextStyle(doc, "rect-1", {
			match: "docs",
			link: "https://example.com",
			fontWeight: "bold",
		});

		docOps.setStyle(doc, ["rect-1"], { fontWeight: "normal" });

		expect(readObject(doc, "rect-1").text).toEqual([
			{ text: "see " },
			{ text: "docs", link: "https://example.com" },
		]);
	});

	it.each([
		["a link that may not be opened", { link: "javascript:alert(1)" }, "link"],
		["an auto highlight", { highlight: "auto" }, "highlight"],
		["code: false", { code: false }, "code"],
		["an unsafe color", { fontColor: "red; } body {" }, "fontColor"],
	])(
		"refuses %s before anything is written, naming the entry",
		(_label, style, field) => {
			const doc = labelledRect();
			const before = JSON.stringify(doc);

			expect(() =>
				docOps.setInlineTextStyles(doc, [
					{ id: "rect-1", match: "see", fontWeight: "bold" },
					{ id: "rect-1", match: "docs", ...style } as SetInlineTextStyleEntry,
				]),
			).toThrow(`entries[1] (rect-1): ${field}: must be `);
			expect(JSON.stringify(doc)).toBe(before);
		},
	);
});

describe("setInlineTextStyle on a slot of rows", () => {
	const cardOps = createDocOps({
		plugins: [{ id: "card-plugin", objects: { "slot-card": cardDefinition } }],
	});
	const rowsDoc = (): CanvasDoc => ({
		version: 1,
		root: [
			{
				id: "card-1",
				type: "slot-card",
				x: 0,
				y: 0,
				width: 180,
				height: 90,
				text: { rows: { text: ["id", "name"] } },
			} as unknown as ObjectDoc,
		],
	});

	it.each([
		[
			"the typography to setStyle",
			{ fontWeight: "bold" },
			"so use setStyle to style the whole of it",
		],
		[
			"a mark to the row's own runs",
			{ link: "https://example.com" },
			"so change link on the runs of the row's own text in the document",
		],
		[
			"both, each its own way",
			{ fontWeight: "bold", link: null, code: true as const },
			"so use setStyle to style the whole of it, and change link / code on the runs of the row's own text in the document",
		],
	])("sends %s", (_label, style, route) => {
		expect(() =>
			cardOps.setInlineTextStyle(rowsDoc(), "card-1", {
				match: "id",
				...style,
			}),
		).toThrow(
			`card-1 ("slot-card") holds rows in that slot, which take no styling on part of one, ${route}`,
		);
	});
});

describe("a slotted type keeping its text outside `text`", () => {
	const gridOps = createDocOps({
		plugins: [
			{
				id: "grid-plugin",
				objects: {
					"cell-grid": cellGridDefinition,
					"slot-card": cardDefinition,
				},
			},
		],
	});
	const gridDoc = (): CanvasDoc => ({
		version: 1,
		root: [
			{
				id: "grid-1",
				type: "cell-grid",
				x: 0,
				y: 0,
				width: 200,
				height: 80,
				cells: [["A", "B"]],
			} as unknown as ObjectDoc,
			{
				id: "card-1",
				type: "slot-card",
				x: 300,
				y: 0,
				width: 180,
				height: 90,
				text: {},
			} as unknown as ObjectDoc,
		],
	});
	/** The refusal's text after "to be <action>", which is the same for every op. */
	const ownPropertiesTail =
		": this type keeps its texts in fields of its own, which the text ops do not reach";

	it("tells setText the text lives in the type's own properties", () => {
		expect(() => gridOps.setText(gridDoc(), "grid-1", "x")).toThrow(
			`grid-1 ("cell-grid") holds no text under \`text\` to be set${ownPropertiesTail}`,
		);
	});

	it("tells getText the text lives in the type's own properties", () => {
		expect(() => gridOps.getText(gridDoc(), "grid-1")).toThrow(
			`grid-1 ("cell-grid") holds no text under \`text\` to be read${ownPropertiesTail}`,
		);
	});

	it("tells setInlineTextStyle the text lives in the type's own properties", () => {
		expect(() =>
			gridOps.setInlineTextStyle(gridDoc(), "grid-1", {
				match: "A",
				fontWeight: "bold",
			}),
		).toThrow(
			`grid-1 ("cell-grid") holds no text under \`text\` to be styled${ownPropertiesTail}`,
		);
	});

	it("names the refused object and its type on the error itself", () => {
		let refusal: unknown;
		try {
			gridOps.getText(gridDoc(), "grid-1");
		} catch (error) {
			refusal = error;
		}

		expect(refusal).toBeInstanceOf(TextKeptInOwnFieldsError);
		expect(refusal).toMatchObject({
			objectId: "grid-1",
			objectType: "cell-grid",
		});
	});

	it("keeps the refusal as the cause of a batch op's failure", () => {
		let failure: unknown;
		try {
			gridOps.setTexts(gridDoc(), [{ id: "grid-1", text: "x" }]);
		} catch (error) {
			failure = error;
		}

		expect(failure).toBeInstanceOf(DocOperationError);
		expect((failure as Error).cause).toBeInstanceOf(TextKeptInOwnFieldsError);
	});

	it("still says a `text` map with no entry has no text slot", () => {
		expect(() => gridOps.setText(gridDoc(), "card-1", "x")).toThrow(
			'card-1 ("slot-card") has no text slot',
		);
		expect(() => gridOps.getText(gridDoc(), "card-1")).toThrow(
			'card-1 ("slot-card") has no text slot',
		);
	});
});

describe("a source-text type's body", () => {
	const sourceOps = createDocOps({
		plugins: [
			{ id: "source-plugin", objects: { "source-card": sourceBodyDefinition } },
		],
	});
	const sourceDoc = (): CanvasDoc => {
		const doc = emptyDoc();
		sourceOps.addObject(doc, "source-card", { x: 0, y: 0, text: "# title" });
		return doc;
	};

	it("is written and read back as the plain characters it holds", () => {
		const doc = sourceDoc();

		sourceOps.setText(doc, "source-card-1", "# title\n\nbody");

		expect(readObject(doc, "source-card-1").text).toBe("# title\n\nbody");
		expect(sourceOps.getText(doc, "source-card-1")).toBe("# title\n\nbody");
	});

	it("refuses a stretch styled on its own, leaving the text untouched", () => {
		const doc = sourceDoc();

		expect(() =>
			sourceOps.setInlineTextStyle(doc, "source-card-1", {
				match: "title",
				fontWeight: "bold",
			}),
		).toThrow(
			'source-card-1 ("source-card") holds its text as a plain string that takes no styling on part of it, so use setStyle to style the whole of it',
		);
		expect(readObject(doc, "source-card-1").text).toBe("# title");
	});

	it("sends a mark to the text itself, setStyle having no place for one", () => {
		expect(() =>
			sourceOps.setInlineTextStyle(sourceDoc(), "source-card-1", {
				match: "title",
				link: "https://example.com",
			}),
		).toThrow(
			'source-card-1 ("source-card") holds its text as a plain string that takes no styling on part of it, so change link in the text itself with setText, where its syntax has a form for it',
		);
	});

	it("is listed as a single text, which setText writes with no slot named", () => {
		expect(
			sourceOps.listTypes().find((summary) => summary.type === "source-card"),
		).toMatchObject({ text: "single" });
	});
});
