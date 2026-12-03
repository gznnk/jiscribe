import type * as CanvasModule from "@jiscribe/canvas";
import type * as CanvasDocModule from "@jiscribe/doc";
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Round-trip of the image export (#55).
 *
 * Export runs through the context menu's Export... entry, the dialog (format,
 * margin, whether to embed the data) and the Export button.
 *
 * - PNG: exported with the default margin (16), then the downloaded PNG (with
 *   the .jis.json in an iTXt chunk) is dropped onto the page and the shapes come
 *   back
 * - SVG: exported with the margin changed to 32, contains no <foreignObject>
 *   (for GitHub), has a viewBox reflecting the given
 *   margin, and its <metadata> .jis.json parses cleanly
 * - Without embedded data: the name is a plain .svg with no .jis marker and the
 *   file has no <metadata>
 * - Transparent background: no background rect is laid down (the default does
 *   lay one down)
 * - Connector labels: written as <text> plus a <rect> box rather than a
 *   foreignObject (B1), and rasterized in PNG too; a label with no fill is
 *   baked in the document's background, transparent export included
 * - Derived geometry: a block text and a height-less shape survive the trip with
 *   the fields they left out still left out
 * - Selection scope: the viewBox covers the selected shape plus the margin and
 *   not the shape left unselected, a shape reaching into that extent is not
 *   drawn, and the embedded source holds the selection alone; the scope is
 *   disabled with nothing selected. A group member selected alone is exported
 *   without its siblings
 *
 * The multi-slot case (record, #167) belongs to the shape that has the slots, so it
 * lives in the uml plugin's own suite (plugins/uml-shapes/e2e/specs/record-image-export).
 */

/**
 * Export through the context menu and dialog, picking the format (and
 * optionally the scope, the margin and whether to embed the data), and return
 * the downloaded file's contents as base64.
 */
const downloadViaExportDialog = async (
	page: Page,
	canvas: CanvasDriver,
	menuPoint: { x: number; y: number },
	format: "png" | "svg",
	options: {
		scope?: "all" | "selection";
		margin?: number;
		includeSource?: boolean;
		transparentBackground?: boolean;
	} = {},
): Promise<{ name: string; base64: string }> => {
	await canvas.openContextMenu(menuPoint);
	await canvas.clickContextMenuCommand("export");
	await expect(page.getByTestId("export-dialog")).toBeVisible();

	if (options.scope !== undefined) {
		await page.getByTestId(`export-dialog:scope-${options.scope}`).check();
	}
	await page.getByTestId(`export-dialog:format-${format}`).check();
	if (options.margin !== undefined) {
		await page.getByTestId("export-dialog:margin").fill(String(options.margin));
	}
	if (options.includeSource === false) {
		await page.getByTestId("export-dialog:include-source").uncheck();
	}
	if (options.transparentBackground) {
		await page.getByTestId("export-dialog:transparent-background").check();
	}

	const downloadPromise = page.waitForEvent("download");
	await page.getByTestId("export-dialog:submit").click();
	const download = await downloadPromise;
	const stream = await download.createReadStream();
	const chunks: Buffer[] = [];
	for await (const chunk of stream) {
		chunks.push(chunk as Buffer);
	}
	return {
		name: download.suggestedFilename(),
		base64: Buffer.concat(chunks).toString("base64"),
	};
};

test("restores the shapes when the exported PNG is dropped back in", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 150, y: 120 }, { x: 400, y: 260 });
	await canvas.typeTextAt({ x: 275, y: 190 }, "round trip");
	await canvas.commitText();
	await canvas.drawShape("Ellipse", { x: 480, y: 300 }, { x: 640, y: 420 });
	await canvas.deselect();

	const before = await canvas.captureObjects();
	expect(before.length).toBe(2);

	// Right-click empty space (no shape there) and export with the default margin of 16.
	const png = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 750, y: 550 },
		"png",
	);
	expect(png.name).toMatch(/\.jis\.png$/);

	// fit-to-content: output pixels are (content bounds + margin 16) x scale 2.
	// The bounds are rect(150..400 x 120..260) union ellipse(480..640 x 300..420).
	const pngBytes = Buffer.from(png.base64, "base64");
	const ihdrWidth = pngBytes.readUInt32BE(16);
	const ihdrHeight = pngBytes.readUInt32BE(20);
	expect(Math.abs(ihdrWidth - (640 - 150 + 32) * 2)).toBeLessThanOrEqual(4);
	expect(Math.abs(ihdrHeight - (420 - 120 + 32) * 2)).toBeLessThanOrEqual(4);

	// Get back to a blank state, then restore by dropping the file.
	await page.reload();
	await expect.poll(async () => (await canvas.captureObjects()).length).toBe(0);

	await page.evaluate(async (base64) => {
		const res = await fetch(`data:image/png;base64,${base64}`);
		const file = new File([await res.blob()], "exported.png", {
			type: "image/png",
		});
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(file);
		const target = document.querySelector(".app")!;
		target.dispatchEvent(
			new DragEvent("drop", {
				bubbles: true,
				cancelable: true,
				dataTransfer,
			}),
		);
	}, png.base64);

	// Wait for the state: the drop restore makes the shapes appear.
	await expect.poll(async () => (await canvas.captureObjects()).length).toBe(2);

	const after = await canvas.captureObjects();
	expect(after.map((obj) => obj.id).sort()).toEqual(
		before.map((obj) => obj.id).sort(),
	);
	expect(after.map((obj) => obj.transform).sort()).toEqual(
		before.map((obj) => obj.transform).sort(),
	);
});

/** Id of the block text: a `width` in the doc, a height measured from the wrapped lines. */
const BLOCK_TEXT_ID = "block-text";

/** Id of the shape whose doc leaves `height` out, its box following its label. */
const AUTO_SHAPE_ID = "auto-shape";

/** Id of the shape stating both dimensions, kept as the control for the two above. */
const SIZED_SHAPE_ID = "sized-shape";

/** Width the block text stores; the height it is drawn at is never stored. */
const BLOCK_TEXT_WIDTH = 260;

/** Width the height-less shape stores, and therefore the width its label wraps at. */
const AUTO_SHAPE_WIDTH = 240;

/** Both dimensions of the control shape, neither of which is derived from anything. */
const SIZED_SHAPE_WIDTH = 200;
const SIZED_SHAPE_HEIGHT = 90;

/**
 * A document exercising the two geometries a drawing gesture cannot produce: a
 * `text` in the block layout, and a `rect` stating no height. Both are injected
 * rather than drawn, and both leave a field out that the export must leave out
 * again.
 */
const derivedGeometryDocText = JSON.stringify({
	version: 1,
	root: [
		{
			id: BLOCK_TEXT_ID,
			type: "text",
			x: 520,
			y: 120,
			textLayout: "block",
			width: BLOCK_TEXT_WIDTH,
			fontSize: 14,
			text: "This paragraph is authored as a single line, so every break it is drawn with comes from the width the document stores.",
		},
		{
			id: AUTO_SHAPE_ID,
			type: "rect",
			x: 160,
			y: 120,
			width: AUTO_SHAPE_WIDTH,
			fontSize: 14,
			text: "This label is one authored line, so the height the box is drawn at is the one its wrapped lines ask for.",
		},
		{
			id: SIZED_SHAPE_ID,
			type: "rect",
			x: 160,
			y: 420,
			width: SIZED_SHAPE_WIDTH,
			height: SIZED_SHAPE_HEIGHT,
			fontSize: 14,
			text: "sized",
		},
	],
});

/** Load a document into the harness canvas through the hook mountPluginHarness installs. */
const loadHarnessDoc = async (page: Page, docText: string): Promise<void> => {
	await page.evaluate((text) => {
		const hook = (
			window as unknown as { __setHarnessDoc?: (docText: string) => void }
		).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, docText);
};

/** Objects of the `.jis.json` embedded in an exported PNG, keyed by their id. */
const readEmbeddedObjects = async (
	page: Page,
	base64: string,
): Promise<Record<string, Record<string, unknown>>> => {
	const objects = await page.evaluate(async (pngBase64) => {
		// The Vite dev server resolves bare ids through /@id/.
		const mod = (await import(
			"/@id/@jiscribe/canvas" as string
		)) as typeof CanvasModule;
		const response = await fetch(`data:image/png;base64,${pngBase64}`);
		const sourceText = await mod.extractCanvasSourceFromPng(
			await response.blob(),
		);
		if (sourceText === null) {
			return null;
		}
		return (JSON.parse(sourceText) as { root: { id: string }[] }).root;
	}, base64);

	expect(objects, "the PNG carries an embedded .jis.json").not.toBeNull();
	return Object.fromEntries(
		objects!.map((object) => [object.id, object as Record<string, unknown>]),
	);
};

/**
 * The two derived geometries as the embedded source states them, asserted
 * against the document that was injected. Written against key presence rather
 * than the derived numbers themselves: the height a box settles at is the text
 * measurer's answer and moves with it, while whether it is written down at all
 * is the contract this spec owns.
 */
const expectDerivedGeometryPreserved = (
	objects: Record<string, Record<string, unknown>>,
): void => {
	const blockText = objects[BLOCK_TEXT_ID];
	expect(blockText.textLayout).toBe("block");
	expect(blockText.width).toBe(BLOCK_TEXT_WIDTH);
	expect(Object.keys(blockText)).not.toContain("height");
	expect(blockText.x).toBe(520);
	expect(blockText.y).toBe(120);

	const autoShape = objects[AUTO_SHAPE_ID];
	expect(autoShape.width).toBe(AUTO_SHAPE_WIDTH);
	expect(Object.keys(autoShape)).not.toContain("height");
	expect(autoShape.x).toBe(160);
	expect(autoShape.y).toBe(120);

	// The control: a shape that did state a height still states it, so the two
	// absences above are the omission travelling and not the key going missing.
	const sizedShape = objects[SIZED_SHAPE_ID];
	expect(sizedShape.width).toBe(SIZED_SHAPE_WIDTH);
	expect(sizedShape.height).toBe(SIZED_SHAPE_HEIGHT);
};

test("keeps a block text and a height-less shape as they were written across the PNG round trip", async ({
	canvas,
	page,
}) => {
	await loadHarnessDoc(page, derivedGeometryDocText);
	await expect(canvas.objectById(AUTO_SHAPE_ID)).toHaveCount(1);
	// The height-less shape is mounted at 0 and grown by the derivation pass, so
	// wait for the grown box rather than exporting a box mid-derivation.
	await expect
		.poll(async () =>
			Number(await canvas.objectById(AUTO_SHAPE_ID).getAttribute("height")),
		)
		.toBeGreaterThan(0);

	const png = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 900, y: 700 },
		"png",
	);
	expectDerivedGeometryPreserved(await readEmbeddedObjects(page, png.base64));

	// Second leg: the PNG goes back in through the drop restore, and what it draws
	// exports to the same source again — the trip through the parser and the
	// object states does not settle the omitted fields into stated ones.
	await page.reload();
	await expect.poll(async () => (await canvas.captureObjects()).length).toBe(0);

	await page.evaluate(async (base64) => {
		const res = await fetch(`data:image/png;base64,${base64}`);
		const file = new File([await res.blob()], "exported.png", {
			type: "image/png",
		});
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(file);
		const target = document.querySelector(".app")!;
		target.dispatchEvent(
			new DragEvent("drop", {
				bubbles: true,
				cancelable: true,
				dataTransfer,
			}),
		);
	}, png.base64);

	await expect.poll(async () => (await canvas.captureObjects()).length).toBe(3);
	await expect
		.poll(async () =>
			Number(await canvas.objectById(AUTO_SHAPE_ID).getAttribute("height")),
		)
		.toBeGreaterThan(0);

	const reexported = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 900, y: 700 },
		"png",
	);
	expectDerivedGeometryPreserved(
		await readEmbeddedObjects(page, reexported.base64),
	);
});

test("exports SVG without foreignObject and restorable from its metadata", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 150, y: 120 }, { x: 400, y: 260 });
	await canvas.typeTextAt({ x: 275, y: 190 }, "svg export\n日本語ラベル");
	await canvas.commitText();
	await canvas.deselect();

	// Pan before exporting so the test shows the export range does not depend on
	// the current view.
	await canvas.middleDrag({ x: 700, y: 500 }, { x: 550, y: 380 });

	// Right-click empty space that is still in view after the pan, and export with margin 32.
	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 550, y: 400 },
		"svg",
		{ margin: 32 },
	);
	expect(svg.name).toMatch(/\.jis\.svg$/);

	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");
	expect(svgText).not.toContain("<foreignObject");
	expect(svgText).toContain("svg export");
	// Standalone, neither the emotion classes nor the --jiscribe-* custom properties
	// resolve, so drawing styles must be baked in as computed values. Missing them
	// leaves fill at its initial black and the shapes turn into black blobs.
	expect(svgText).not.toContain("var(--");
	expect(svgText).toMatch(/style="[^"]*stroke:/);

	// fit-to-content: even after panning, the viewBox is the content bounds plus the
	// given margin of 32 (the rect was drawn at 150,120-400,260).
	const viewBoxMatch = svgText.match(/viewBox="([^"]+)"/);
	expect(viewBoxMatch).not.toBeNull();
	const [vbX, vbY, vbWidth, vbHeight] = viewBoxMatch![1]
		.split(/\s+/)
		.map(Number);
	expect(Math.abs(vbX - (150 - 32))).toBeLessThanOrEqual(2);
	expect(Math.abs(vbY - (120 - 32))).toBeLessThanOrEqual(2);
	expect(Math.abs(vbWidth - (250 + 64))).toBeLessThanOrEqual(4);
	expect(Math.abs(vbHeight - (140 + 64))).toBeLessThanOrEqual(4);

	// The .jis.json in metadata satisfies Canvas's input contract (a parsed doc).
	const parsed = await page.evaluate(async (text) => {
		// The Vite dev server resolves bare ids through /@id/.
		const mod = (await import(
			"/@id/@jiscribe/canvas" as string
		)) as typeof CanvasModule;
		const docMod = (await import(
			"/@id/@jiscribe/doc" as string
		)) as typeof CanvasDocModule;
		const svgDoc = new DOMParser().parseFromString(text, "image/svg+xml");
		const source = mod.extractCanvasSource(
			svgDoc.documentElement as unknown as SVGSVGElement,
		);
		if (!source) {
			return null;
		}
		return docMod.createCanvasParser().parse(JSON.stringify(source));
	}, svgText);

	expect(parsed?.kind).toBe("ok");
});

test("exports a plain .svg with no metadata when data embedding is off", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 150, y: 120 }, { x: 400, y: 260 });
	await canvas.deselect();

	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 700, y: 500 },
		"svg",
		{ includeSource: false },
	);

	// A plain .svg without the .jis marker that signals "re-editable".
	expect(svg.name).toMatch(/\.svg$/);
	expect(svg.name).not.toMatch(/\.jis\.svg$/);

	// No embedded source: neither <metadata> nor the jiscribe namespace. The image
	// itself still draws normally; baking styles in is independent of the source.
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");
	expect(svgText).not.toContain("<metadata");
	expect(svgText).not.toContain("jiscribe.dev/ns/canvas");
	expect(svgText).toMatch(/style="[^"]*stroke:/);
});

test("writes a body styled per range as one <tspan> per run", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 540, y: 300 });
	await canvas.typeTextAt({ x: 420, y: 250 }, "Payment failed");
	// Bold the first word only, so the line has to be written as two runs.
	await page.keyboard.press("Home");
	for (let i = 0; i < 7; i++) {
		await page.keyboard.press("Shift+ArrowRight");
	}
	await page.keyboard.press("ControlOrMeta+b");
	await canvas.commitText();
	await canvas.deselect();

	// Data embedding off, so a match can only come from the rendered <text>.
	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 750, y: 550 },
		"svg",
		{ includeSource: false },
	);
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");

	const textBlock = (svgText.match(/<text\b[\s\S]*?<\/text>/g) ?? []).find(
		(block) => block.includes("Payment"),
	);
	expect(textBlock, "the styled body is emitted as <text>").toBeDefined();
	// The line is one <tspan> holding a nested one per run: the bold word carries
	// the weight it does not inherit, the rest carries none.
	expect(textBlock).toMatch(
		/<tspan[^>]*font-weight="(bold|700)"[^>]*>Payment<\/tspan>/,
	);
	expect(textBlock).toContain(" failed</tspan>");
});

// The box's underline runs through every run; a run's own line is drawn beside it.
test("keeps the box's underline through a run styled on its own", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 540, y: 300 });
	await canvas.typeTextAt({ x: 420, y: 250 }, "Payment failed");
	await page.keyboard.press("Home");
	for (let i = 0; i < 7; i++) {
		await page.keyboard.press("Shift+ArrowRight");
	}
	await page.keyboard.press("ControlOrMeta+Shift+X");
	await canvas.commitText();
	await canvas.selectAt({ x: 420, y: 250 });
	await canvas.openPropertyPanel();
	await page.click(selectors.propertyPanelCommand("toggleUnderline"));
	await canvas.closePropertyPanel();
	await canvas.deselect();

	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 750, y: 550 },
		"svg",
		{ includeSource: false },
	);
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");

	const textBlock = (svgText.match(/<text\b[\s\S]*?<\/text>/g) ?? []).find(
		(block) => block.includes("Payment"),
	);
	expect(textBlock).toMatch(/<text\b[^>]*text-decoration="underline"/);
	expect(textBlock).toMatch(
		/<tspan[^>]*text-decoration="underline line-through"[^>]*>Payment<\/tspan>/,
	);
	expect(textBlock).toMatch(/<tspan>( |&nbsp;|\u00a0)failed<\/tspan>/);
});

/**
 * Whether a background rect is present: the rect buildExportSvg lays down to
 * cover the whole viewBox via a fill attribute. Shape rects are transform/style
 * based, so they do not match.
 */
const hasBackgroundRect = (svgText: string): boolean => {
	const viewBoxMatch = svgText.match(/viewBox="([^"]+)"/);
	expect(viewBoxMatch).not.toBeNull();
	const [x, y, width, height] = viewBoxMatch![1].split(/\s+/);
	return new RegExp(
		`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="`,
	).test(svgText);
};

test("lays down no background rect when the SVG is exported with a transparent background", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 150, y: 120 }, { x: 400, y: 260 });
	await canvas.deselect();

	// Pin down first that the default (opaque) really does lay a background rect
	// down, then check that asking for transparency removes it.
	const opaque = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 700, y: 500 },
		"svg",
	);
	const opaqueText = Buffer.from(opaque.base64, "base64").toString("utf-8");
	expect(hasBackgroundRect(opaqueText)).toBe(true);

	const transparent = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 700, y: 500 },
		"svg",
		{ transparentBackground: true },
	);
	const transparentText = Buffer.from(transparent.base64, "base64").toString(
		"utf-8",
	);
	expect(hasBackgroundRect(transparentText)).toBe(false);
	// The shape itself is still drawn.
	expect(transparentText).toMatch(/style="[^"]*stroke:/);
});

type Box = { x: number; y: number; width: number; height: number };

/** Label background color; being different from the default is what makes the check meaningful. */
const LABEL_FILL = "rgb(220, 38, 38)";
/** Label border color; being different from the default is what makes the check meaningful. */
const LABEL_STROKE = "rgb(59, 130, 246)";
/** Label border width in px; different from the default. */
const LABEL_STROKE_WIDTH = 2;

/** Locator for the label box, i.e. the LabelBox div inside the foreignObject. */
const labelBoxOf = (canvas: CanvasDriver) =>
	canvas.page
		.locator("foreignObject[data-kind=connector][data-part='textSlot:label']")
		.locator("div")
		.first();

/** Geometry attributes of the label foreignObject, i.e. the label box in world coordinates. */
const labelForeignObjectBox = async (canvas: CanvasDriver): Promise<Box> => {
	const attributes = await canvas.page
		.locator("foreignObject[data-kind=connector][data-part='textSlot:label']")
		.evaluate((element) => ({
			x: element.getAttribute("x"),
			y: element.getAttribute("y"),
			width: element.getAttribute("width"),
			height: element.getAttribute("height"),
		}));
	return {
		x: Number(attributes.x),
		y: Number(attributes.y),
		width: Number(attributes.width),
		height: Number(attributes.height),
	};
};

/**
 * Connect two rectangles, attach a label styled away from the defaults (red
 * background, 2px blue border), and move it off its default position.
 */
const setupStyledLabeledConnector = async (
	canvas: CanvasDriver,
): Promise<void> => {
	await canvas.drawShape("Rectangle", { x: 300, y: 150 }, { x: 500, y: 250 });
	await canvas.deselect();
	await canvas.drawShape("Rectangle", { x: 700, y: 300 }, { x: 900, y: 400 });
	await canvas.deselect();

	await canvas.selectAt({ x: 400, y: 200 });
	const connectorId = await canvas.createConnector("rightCenter", {
		x: 715,
		y: 350,
	});
	await canvas.deselect();

	// Double-click on the line (midpoint of the first segment) to attach a label.
	const points = (await canvas.objectById(connectorId).getAttribute("points"))!
		.trim()
		.split(/\s+/)
		.map((pair) => {
			const [x, y] = pair.split(",").map(Number);
			return { x, y };
		});
	const onLine = {
		x: (points[0].x + points[1].x) / 2,
		y: (points[0].y + points[1].y) / 2,
	};
	await canvas.typeTextAt(onLine, "Yes");
	await canvas.commitText();

	// Move background and border off the defaults so the export can be checked for both.
	await canvas.clickAt(onLine);
	await canvas.openObjectMenu("label-bg-color");
	await canvas.page.click(selectors.objectMenuSet("label.fill", "#dc2626"));
	await canvas.openObjectMenu("label-border-style");
	await canvas.setNumberInput("label.strokeWidth", LABEL_STROKE_WIDTH);
	await canvas.openObjectMenu("label-border-color");
	await canvas.page.click(selectors.objectMenuSet("label.stroke", "#3b82f6"));

	const labelBox = labelBoxOf(canvas);
	await expect(labelBox).toHaveCSS("background-color", LABEL_FILL);
	await expect(labelBox).toHaveCSS("border-top-color", LABEL_STROKE);

	// Move it off the default position, the midpoint used when label.position and
	// label.offset are unset. Deselect first: while selected the control handles
	// overlap the label.
	await canvas.deselect();
	const before = await labelForeignObjectBox(canvas);
	const screenBox = await labelBox.boundingBox();
	if (!screenBox) {
		throw new Error("cannot read the position of the label box");
	}
	const grabPoint = canvas.toContent({
		x: screenBox.x + screenBox.width / 2,
		y: screenBox.y + screenBox.height / 2,
	});
	await canvas.drag(grabPoint, { x: grabPoint.x, y: grabPoint.y - 40 }, 10);
	await expect
		.poll(async () => (await labelForeignObjectBox(canvas)).y, {
			message: "the drag moves the label off its default position",
		})
		.toBeLessThan(before.y - 20);
};

type SvgAttributes = Record<string, string>;

/** Collect the opening tags of the given tag name from SVG text and return their attributes by name. */
const parseTagAttributes = (
	svgText: string,
	tagName: string,
): SvgAttributes[] =>
	(svgText.match(new RegExp(`<${tagName}\\b[^>]*>`, "g")) ?? []).map((tag) => {
		const attributes: SvgAttributes = {};
		for (const [, name, value] of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) {
			attributes[name] = value;
		}
		return attributes;
	});

/** Split the viewBox into its four numbers. */
const parseViewBox = (svgText: string): Box => {
	const viewBoxMatch = svgText.match(/viewBox="([^"]+)"/);
	expect(viewBoxMatch).not.toBeNull();
	const [x, y, width, height] = viewBoxMatch![1].split(/\s+/).map(Number);
	return { x, y, width, height };
};

/** The shape the selection-scope specs select. */
const PICKED_SHAPE_ID = "picked";

/** The picked shape's text, which is how the exported SVG shows it was drawn. */
const PICKED_SHAPE_TEXT = "picked label";

/** A shape reaching into the picked one's extent, left unselected. */
const INTRUDER_SHAPE_ID = "intruder";

/** The intruder's text, which the exported SVG must not hold. */
const INTRUDER_SHAPE_TEXT = "intruder label";

/** A shape well away from the picked one, left unselected. */
const DISTANT_SHAPE_ID = "distant";

/**
 * The picked rect (150,120-400,260), the intruder overlapping its bottom-right
 * corner on top of it, and a distant ellipse (600,420-760,540).
 */
const selectionScopeDocText = JSON.stringify({
	version: 1,
	root: [
		{
			id: PICKED_SHAPE_ID,
			type: "rect",
			x: 150,
			y: 120,
			width: 250,
			height: 140,
			text: PICKED_SHAPE_TEXT,
		},
		{
			id: INTRUDER_SHAPE_ID,
			type: "rect",
			x: 330,
			y: 210,
			width: 150,
			height: 120,
			text: INTRUDER_SHAPE_TEXT,
		},
		{
			id: DISTANT_SHAPE_ID,
			type: "ellipse",
			cx: 680,
			cy: 480,
			rx: 80,
			ry: 60,
		},
	],
});

/** The ids at the root of the `.jis` source an exported SVG embeds, null when it embeds none. */
const readEmbeddedSvgRootIds = async (
	page: Page,
	svgText: string,
): Promise<string[] | null> =>
	await page.evaluate(async (text) => {
		// The Vite dev server resolves bare ids through /@id/.
		const mod = (await import(
			"/@id/@jiscribe/canvas" as string
		)) as typeof CanvasModule;
		const svgDoc = new DOMParser().parseFromString(text, "image/svg+xml");
		const source = mod.extractCanvasSource(
			svgDoc.documentElement as unknown as SVGSVGElement,
		);
		return source ? source.root.map((obj) => obj.id) : null;
	}, svgText);

test("exports the selected shape alone when the scope is the selection", async ({
	canvas,
	page,
}) => {
	await loadHarnessDoc(page, selectionScopeDocText);
	await expect(canvas.objectById(DISTANT_SHAPE_ID)).toHaveCount(1);

	// With nothing selected the scope cannot be the selection.
	await canvas.openContextMenu({ x: 900, y: 650 });
	await canvas.clickContextMenuCommand("export");
	await expect(page.getByTestId("export-dialog")).toBeVisible();
	await expect(
		page.getByTestId("export-dialog:scope-selection"),
	).toBeDisabled();
	await expect(page.getByTestId("export-dialog:scope-all")).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("export-dialog")).toHaveCount(0);

	// Right-clicking empty space keeps the selection made beforehand.
	await canvas.selectAt({ x: 200, y: 150 });
	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 900, y: 650 },
		"svg",
		{ scope: "selection" },
	);
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");

	// The rect (150,120-400,260) plus the default margin of 16, with the
	// ellipse starting at x 600 left outside.
	const viewBox = parseViewBox(svgText);
	expect(Math.abs(viewBox.x - (150 - 16))).toBeLessThanOrEqual(2);
	expect(Math.abs(viewBox.y - (120 - 16))).toBeLessThanOrEqual(2);
	expect(Math.abs(viewBox.width - (250 + 32))).toBeLessThanOrEqual(4);
	expect(Math.abs(viewBox.height - (140 + 32))).toBeLessThanOrEqual(4);
	expect(viewBox.x + viewBox.width).toBeLessThan(600);
	expect(viewBox.y + viewBox.height).toBeLessThan(420);

	// The intruder reaches into that extent, yet only the selection is drawn.
	expect(svgText).toContain(PICKED_SHAPE_TEXT);
	expect(svgText).not.toContain(INTRUDER_SHAPE_TEXT);

	// The embedded source is the selection alone, as a paste of it would be.
	expect(await readEmbeddedSvgRootIds(page, svgText)).toEqual([
		PICKED_SHAPE_ID,
	]);

	// The canvas draws every shape again once the export is done.
	await expect(canvas.objectById(INTRUDER_SHAPE_ID)).toHaveCount(1);
	await expect(canvas.objectById(DISTANT_SHAPE_ID)).toHaveCount(1);
});

/** The group holding the picked shape and the intruder in the group-member export spec. */
const GROUP_ID = "pair";

/**
 * The picked rect (150,120-400,260) and its sibling overlapping its bottom-right
 * corner on top of it, both members of one group.
 */
const groupMemberScopeDocText = JSON.stringify({
	version: 1,
	root: [
		{
			id: GROUP_ID,
			type: "group",
			children: [
				{
					id: PICKED_SHAPE_ID,
					type: "rect",
					x: 150,
					y: 120,
					width: 250,
					height: 140,
					text: PICKED_SHAPE_TEXT,
				},
				{
					id: INTRUDER_SHAPE_ID,
					type: "rect",
					x: 330,
					y: 210,
					width: 150,
					height: 120,
					text: INTRUDER_SHAPE_TEXT,
				},
			],
		},
	],
});

test("exports a group member alone, without its siblings, when the scope is the selection", async ({
	canvas,
	page,
}) => {
	await loadHarnessDoc(page, groupMemberScopeDocText);
	await expect(canvas.objectById(INTRUDER_SHAPE_ID)).toHaveCount(1);

	// The first click selects the group, the second (far enough away not to pair
	// into a double click) goes down to the member under it.
	await canvas.selectAt({ x: 200, y: 150 });
	await expect.poll(() => canvas.selectedObjectIds()).toEqual([GROUP_ID]);
	await canvas.clickAt({ x: 220, y: 150 });
	await expect
		.poll(() => canvas.selectedObjectIds())
		.toEqual([PICKED_SHAPE_ID]);

	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 900, y: 650 },
		"svg",
		{ scope: "selection" },
	);
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");

	// The member (150,120-400,260) plus the default margin of 16.
	const viewBox = parseViewBox(svgText);
	expect(Math.abs(viewBox.x - (150 - 16))).toBeLessThanOrEqual(2);
	expect(Math.abs(viewBox.y - (120 - 16))).toBeLessThanOrEqual(2);
	expect(Math.abs(viewBox.width - (250 + 32))).toBeLessThanOrEqual(4);
	expect(Math.abs(viewBox.height - (140 + 32))).toBeLessThanOrEqual(4);

	// The sibling reaches into that extent, yet only the member is drawn.
	expect(svgText).toContain(`data-id="${PICKED_SHAPE_ID}"`);
	expect(svgText).toContain(PICKED_SHAPE_TEXT);
	expect(svgText).not.toContain(`data-id="${INTRUDER_SHAPE_ID}"`);
	expect(svgText).not.toContain(INTRUDER_SHAPE_TEXT);

	expect(await readEmbeddedSvgRootIds(page, svgText)).toEqual([
		PICKED_SHAPE_ID,
	]);

	// The canvas draws the sibling again once the export is done.
	await expect(canvas.objectById(INTRUDER_SHAPE_ID)).toHaveCount(1);
});

test("writes connector labels as <text> plus a box <rect> rather than a foreignObject", async ({
	canvas,
	page,
}) => {
	await setupStyledLabeledConnector(canvas);
	const labelBox = await labelForeignObjectBox(canvas);

	await canvas.deselect();
	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 200, y: 550 },
		"svg",
	);
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");

	// No foreignObject survives; GitHub would strip one.
	expect(svgText).not.toContain("<foreignObject");

	// The box: a rect at the same position and size as the label foreignObject, with
	// fill and border. CSS borders are drawn inside, so the SVG stroke sits inset by
	// half the line width.
	const labelRect = parseTagAttributes(svgText, "rect").find(
		(attributes) => attributes.fill === LABEL_FILL,
	);
	expect(
		labelRect,
		"a rect with the label background color is emitted",
	).toBeDefined();
	expect(labelRect!.stroke).toBe(LABEL_STROKE);
	expect(Number(labelRect!["stroke-width"])).toBe(LABEL_STROKE_WIDTH);
	const inset = LABEL_STROKE_WIDTH / 2;
	expect(Math.abs(Number(labelRect!.x) - (labelBox.x + inset))).toBeLessThan(1);
	expect(Math.abs(Number(labelRect!.y) - (labelBox.y + inset))).toBeLessThan(1);
	expect(
		Math.abs(Number(labelRect!.width) - (labelBox.width - inset * 2)),
	).toBeLessThan(1);
	expect(
		Math.abs(Number(labelRect!.height) - (labelBox.height - inset * 2)),
	).toBeLessThan(1);

	// The text: a native <text>, centered in the box.
	const labelTextBlock = (svgText.match(/<text\b[\s\S]*?<\/text>/g) ?? []).find(
		(block) => block.includes(">Yes<"),
	);
	expect(labelTextBlock, "the label string is emitted as <text>").toBeDefined();
	const tspan = parseTagAttributes(labelTextBlock!, "tspan")[0];
	expect(
		Math.abs(Number(tspan.x) - (labelBox.x + labelBox.width / 2)),
	).toBeLessThan(1);
	expect(Number(tspan.y)).toBeGreaterThan(labelBox.y);
	expect(Number(tspan.y)).toBeLessThan(labelBox.y + labelBox.height);

	// The label box fits inside the viewBox; the label is part of the connector's extent.
	const viewBox = parseViewBox(svgText);
	expect(viewBox.x).toBeLessThanOrEqual(labelBox.x);
	expect(viewBox.y).toBeLessThanOrEqual(labelBox.y);
	expect(viewBox.x + viewBox.width).toBeGreaterThanOrEqual(
		labelBox.x + labelBox.width,
	);
	expect(viewBox.y + viewBox.height).toBeGreaterThanOrEqual(
		labelBox.y + labelBox.height,
	);
});

/** A labeled connector whose label is styled per range and aligned left. */
const richLabelDocText = JSON.stringify({
	version: 1,
	root: [
		{ id: "rich-source", type: "rect", x: 150, y: 150, width: 80, height: 60 },
		{ id: "rich-target", type: "rect", x: 550, y: 150, width: 80, height: 60 },
		{
			id: "rich-connector",
			type: "connector",
			points: [],
			routing: "straight",
			source: { owner: { id: "rich-source" }, anchor: { kind: "center" } },
			target: { owner: { id: "rich-target" }, anchor: { kind: "center" } },
			label: {
				text: [{ text: "Yes", fontWeight: "bold" }, { text: "\nor no" }],
				textAlign: "left",
			},
		},
	],
});

test("writes a connector label styled per range as one <tspan> per run, anchored by its textAlign, and embeds the runs", async ({
	canvas,
	page,
}) => {
	await loadHarnessDoc(page, richLabelDocText);
	await expect(canvas.objectById("rich-connector")).toHaveCount(1);

	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 200, y: 550 },
		"svg",
	);
	const svgText = Buffer.from(svg.base64, "base64").toString("utf-8");

	const labelTextBlock = (svgText.match(/<text\b[\s\S]*?<\/text>/g) ?? []).find(
		(block) => block.includes("or no"),
	);
	expect(labelTextBlock, "the label is emitted as <text>").toBeDefined();
	expect(labelTextBlock).toMatch(/text-anchor="start"/);
	expect(labelTextBlock).toMatch(
		/<tspan[^>]*font-weight="(bold|700)"[^>]*>Yes<\/tspan>/,
	);

	const embeddedLabel = await page.evaluate(async (text) => {
		// The Vite dev server resolves bare ids through /@id/.
		const mod = (await import(
			"/@id/@jiscribe/canvas" as string
		)) as typeof CanvasModule;
		const svgDoc = new DOMParser().parseFromString(text, "image/svg+xml");
		const source = mod.extractCanvasSource(
			svgDoc.documentElement as unknown as SVGSVGElement,
		);
		const connector = source?.root.find(
			(object) => object.id === "rich-connector",
		) as { label?: unknown } | undefined;
		return connector?.label;
	}, svgText);
	expect(embeddedLabel).toEqual({
		text: [{ text: "Yes", fontWeight: "bold" }, { text: "\nor no" }],
		textAlign: "left",
	});
});

/** The document background of the label-knockout export spec, far from the theme's #1e1e1e. */
const KNOCKOUT_DOC_BACKGROUND = "rgb(22, 163, 74)";

/** A labeled connector whose label leaves `fill` unset, on a document with its own background. */
const labelKnockoutDocText = JSON.stringify({
	version: 1,
	background: "#16a34a",
	root: [
		{
			id: "knockout-source",
			type: "rect",
			x: 150,
			y: 150,
			width: 80,
			height: 60,
		},
		{
			id: "knockout-target",
			type: "rect",
			x: 550,
			y: 150,
			width: 80,
			height: 60,
		},
		{
			id: "knockout-connector",
			type: "connector",
			points: [],
			routing: "straight",
			source: { owner: { id: "knockout-source" }, anchor: { kind: "center" } },
			target: { owner: { id: "knockout-target" }, anchor: { kind: "center" } },
			label: { text: "Yes" },
		},
	],
});

test("bakes a label with no fill in the document background, transparent export included", async ({
	canvas,
	page,
}) => {
	await loadHarnessDoc(page, labelKnockoutDocText);
	await expect(labelBoxOf(canvas)).toHaveCSS(
		"background-color",
		KNOCKOUT_DOC_BACKGROUND,
	);
	const labelBox = await labelForeignObjectBox(canvas);

	// The label rect is told from the background rect by sitting on the label's box.
	const findLabelRect = (svgText: string) =>
		parseTagAttributes(svgText, "rect").find(
			(attributes) =>
				Math.abs(Number(attributes.x) - labelBox.x) < 1 &&
				Math.abs(Number(attributes.y) - labelBox.y) < 1 &&
				Math.abs(Number(attributes.width) - labelBox.width) < 1,
		);

	for (const transparentBackground of [false, true]) {
		const svg = await downloadViaExportDialog(
			page,
			canvas,
			{ x: 700, y: 500 },
			"svg",
			{ transparentBackground },
		);
		const labelRect = findLabelRect(
			Buffer.from(svg.base64, "base64").toString("utf-8"),
		);
		expect(
			labelRect,
			`a rect on the label box is emitted (transparent: ${transparentBackground})`,
		).toBeDefined();
		expect(labelRect!.fill).toBe(KNOCKOUT_DOC_BACKGROUND);
	}
});

test("rasterizes connector labels in the PNG export too", async ({
	canvas,
	page,
}) => {
	await setupStyledLabeledConnector(canvas);
	const labelBox = await labelForeignObjectBox(canvas);

	// The viewBox used to convert world coordinates to pixels is taken from the SVG;
	// both use the same margin, so the output regions coincide.
	await canvas.deselect();
	const svg = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 200, y: 550 },
		"svg",
	);
	const viewBox = parseViewBox(
		Buffer.from(svg.base64, "base64").toString("utf-8"),
	);

	const png = await downloadViaExportDialog(
		page,
		canvas,
		{ x: 200, y: 550 },
		"png",
	);

	// Pixels of the background color exist inside the label box, in the filled area
	// away from the border and the text.
	const fillPixelCount = await page.evaluate(
		async ({ base64, region, color }) => {
			const image = new Image();
			await new Promise((resolve, reject) => {
				image.onload = resolve;
				image.onerror = reject;
				image.src = `data:image/png;base64,${base64}`;
			});
			const canvasElement = document.createElement("canvas");
			canvasElement.width = image.naturalWidth;
			canvasElement.height = image.naturalHeight;
			const context = canvasElement.getContext("2d")!;
			context.drawImage(image, 0, 0);

			const scale = image.naturalWidth / region.viewBoxWidth;
			const { data } = context.getImageData(
				Math.round((region.x - region.viewBoxX) * scale),
				Math.round((region.y - region.viewBoxY) * scale),
				Math.max(1, Math.round(region.width * scale)),
				Math.max(1, Math.round(region.height * scale)),
			);
			let count = 0;
			for (let i = 0; i < data.length; i += 4) {
				if (
					Math.abs(data[i] - color.r) < 20 &&
					Math.abs(data[i + 1] - color.g) < 20 &&
					Math.abs(data[i + 2] - color.b) < 20
				) {
					count++;
				}
			}
			return count;
		},
		{
			base64: png.base64,
			// Look only inside the box, clear of the 2px border and the padding.
			region: {
				x: labelBox.x + 4,
				y: labelBox.y + 4,
				width: labelBox.width - 8,
				height: labelBox.height - 8,
				viewBoxX: viewBox.x,
				viewBoxY: viewBox.y,
				viewBoxWidth: viewBox.width,
			},
			color: { r: 220, g: 38, b: 38 },
		},
	);

	expect(fillPixelCount).toBeGreaterThan(20);
});

test("closes the dialog on Escape without clearing the selection", async ({
	canvas,
	page,
}) => {
	await canvas.drawShape("Rectangle", { x: 150, y: 120 }, { x: 400, y: 260 });
	await canvas.deselect();
	await canvas.selectAt({ x: 275, y: 190 });

	// The context menu opens only on a right-click in empty space, which keeps the selection.
	await canvas.openContextMenu({ x: 700, y: 500 });
	await canvas.clickContextMenuCommand("export");
	await expect(page.getByTestId("export-dialog")).toBeVisible();

	// Press Escape with focus still on the Canvas container rather than an input
	// field: DeselectAllCommand on the bubble phase must not take it, so only the
	// dialog closes.
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("export-dialog")).toHaveCount(0);
	await expect(page.locator("[data-kind=control]").first()).toBeVisible();
});
