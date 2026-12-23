import type { CanvasDoc } from "@jiscribe/doc";
import type { Rect } from "@jiscribe/geometry";

import {
	bakeHtmlOverlayStyles,
	type HtmlOverlayPair,
} from "./bakeHtmlOverlayStyles";
import { embedCanvasSource } from "./canvasSourceMetadata";
import {
	connectorLabelToSvgGroup,
	foreignObjectToSvgText,
	isConnectorLabelForeignObject,
} from "./foreignObjectToSvgText";
import { readBlobAsDataUri } from "./readBlobAsDataUri";
import { isTransparentColor } from "../../foundation/color/isTransparentColor";

const SVG_NS = "http://www.w3.org/2000/svg";

/** What is opted out of image export (control overlays, the grid, ...): the element with everything in it. */
const EXCLUDED_SELECTOR = '[data-canvas-export="exclude"]';

/** A foreignObject whose HTML the PNG export keeps (TextOverlayFrame's `exportAs`). */
const HTML_OVERLAY_SELECTOR = 'foreignObject[data-canvas-export="html"]';

/**
 * What the export does with a foreignObject marked `data-canvas-export="html"`.
 * Every other foreignObject becomes native `<text>` either way.
 *
 * - `"flatten"`: converts it to `<text>` like the rest (the SVG export, whose
 *   file GitHub would strip a foreignObject from)
 * - `"keep"`: keeps it as HTML with its computed styles baked in (the PNG export)
 */
export type HtmlOverlayExport = "flatten" | "keep";

/** A marked foreignObject the export kept as HTML, with the `<text>` it would have become. */
export type KeptHtmlOverlay = {
	/** The kept foreignObject, inside the export clone. */
	foreignObject: Element;
	/**
	 * What the SVG export draws in its place, built while the live tree was still
	 * in the snapshot's render scope; null when the overlay holds no text.
	 */
	plainTextReplacement: SVGGElement | null;
};

/** An export clone and the HTML overlays it kept. */
export type HtmlOverlayExportSvg = {
	exportSvg: SVGSVGElement;
	/** Empty for `"flatten"`, and for a `"keep"` clone with no marked overlay left in it. */
	keptHtmlOverlays: KeptHtmlOverlay[];
};

/**
 * Reads the bytes of one image file, as the canvas resolved it
 * (see useDocImages). The lookup itself is synchronous — the resolution already
 * happened — so it can be called from inside the synchronous clone.
 *
 * @param src - The `src` an image object stores, taken off the live `<image>`
 * @returns The file's bytes, or undefined for a file that is not resolved — the export then drops that `<image>` rather than keeping a URL nothing outside the tab can read
 */
export type ResolveImageBlob = (src: string) => Blob | undefined;

export type BuildExportSvgOptions = {
	/** Editing source (`.jis`) to embed. Omit to skip the metadata. */
	source?: CanvasDoc;
	/**
	 * Written as the root's `<title>`, the name a viewer or screen reader gives
	 * the image (the document's `meta.name`). Omit, or pass `""`, for none.
	 */
	title?: string;
	/**
	 * Written as the root's `<desc>`, after the `<title>` (the document's
	 * `meta.description`). Omit, or pass `""`, for none.
	 */
	description?: string;
	/**
	 * Background color. When omitted, the live SVG's computed
	 * `background-color` is used. A color that paints nothing — `""`,
	 * `"transparent"`, or a hex / `rgb()` / `rgba()` color with alpha 0 — skips
	 * the background rect entirely. `hsl()`, named colors and `var(...)` are not
	 * recognized as transparent and always get a rect.
	 */
	background?: string;
	/**
	 * Reads the bytes an `<image>` is drawn from, so the export carries them
	 * itself; the live href is a blob URL, which names nothing outside the tab it
	 * was made in. Omit it — or leave a file unresolved — and those images are
	 * dropped from the output. Read by {@link inlineExportImages}, not by the
	 * synchronous {@link buildExportSvg}.
	 */
	resolveImageBlob?: ResolveImageBlob;
	/**
	 * Region to export, in world coordinates (e.g. fit-to-content bounds).
	 * It becomes both the viewBox and the logical output size, making the
	 * image independent of the current pan/zoom and window size. When
	 * omitted, the live viewBox (the current view) is exported as-is.
	 */
	viewBox?: Rect;
};

/** Creates a single Canvas 2D context used for text measurement. */
const createMeasureContext = (): CanvasRenderingContext2D => {
	const context = document.createElement("canvas").getContext("2d");
	if (!context) {
		throw new Error("Failed to acquire 2D context for text measurement");
	}
	return context;
};

/**
 * Rendering properties baked from the live computed style into the clone.
 *
 * Shape paint is applied via emotion classes and theme CSS custom properties
 * (`var(--jiscribe-*)` on the Canvas root — issue #38 / doc 08), neither of
 * which survives outside the document: serialized SVG loses the class rules,
 * and a detached tree cannot resolve the custom properties, so `fill` falls
 * back to its initial value (black). Baking the computed values makes the
 * export self-contained.
 */
const BAKED_STYLE_PROPERTIES = [
	"fill",
	"fill-opacity",
	"fill-rule",
	"stroke",
	"stroke-width",
	"stroke-dasharray",
	"stroke-dashoffset",
	"stroke-linecap",
	"stroke-linejoin",
	"stroke-miterlimit",
	"stroke-opacity",
	"opacity",
	// currentColor references (e.g. in markers) resolve through this
	"color",
] as const;

/** An element of the live canvas and its counterpart in the export clone. */
type ElementPair = { live: Element; cloned: Element };

const isForeignObjectPair = ({ live }: ElementPair): boolean =>
	live.localName === "foreignObject";

/**
 * Pairs every element under `live` that the export draws with its clone, in tree
 * order. An excluded subtree is stepped over, so nothing after this reads its
 * styles however much it holds, and a foreignObject is listed without its content.
 *
 * @param cloned - The clone of `live`, whose structure is still the same
 */
const pairExportedElements = (
	live: Element,
	cloned: Element,
	pairs: ElementPair[] = [],
): ElementPair[] => {
	let liveChild = live.firstElementChild;
	let clonedChild = cloned.firstElementChild;
	while (liveChild !== null && clonedChild !== null) {
		if (!liveChild.matches(EXCLUDED_SELECTOR)) {
			const pair = { live: liveChild, cloned: clonedChild };
			pairs.push(pair);
			if (!isForeignObjectPair(pair)) {
				pairExportedElements(liveChild, clonedChild, pairs);
			}
		}
		liveChild = liveChild.nextElementSibling;
		clonedChild = clonedChild.nextElementSibling;
	}
	return pairs;
};

/**
 * Bakes the rendering-relevant computed styles of every exported SVG element
 * into inline styles on its clone, and drops the class attributes that are
 * meaningless outside the document.
 * A foreignObject is skipped — each is either converted to native `<text>`
 * (with its own computed-style reads) or, when kept as HTML, baked by
 * bakeHtmlOverlayStyles afterwards.
 */
const bakeComputedStyles = (elementPairs: readonly ElementPair[]): void => {
	for (const pair of elementPairs) {
		const { live, cloned } = pair;
		if (!(cloned instanceof SVGElement) || isForeignObjectPair(pair)) {
			continue;
		}
		const computed = getComputedStyle(live);
		for (const property of BAKED_STYLE_PROPERTIES) {
			const value = computed.getPropertyValue(property);
			if (value !== "") {
				cloned.style.setProperty(property, value);
			}
		}
		cloned.removeAttribute("class");
	}
};

/**
 * Puts a text-only element ahead of everything else in `svg`; an absent or empty
 * text puts nothing. The text goes in as `textContent`, which serialization escapes.
 */
const prependTextElement = (
	svg: SVGSVGElement,
	tagName: "title" | "desc",
	text: string | undefined,
): void => {
	if (text === undefined || text === "") {
		return;
	}
	const textElement = document.createElementNS(SVG_NS, tagName);
	textElement.textContent = text;
	svg.insertBefore(textElement, svg.firstChild);
};

/** Returns the logical size (CSS pixels) of the SVG. */
export const getSvgSize = (
	svg: SVGSVGElement,
): { width: number; height: number } => {
	const width = svg.width.baseVal.value;
	const height = svg.height.baseVal.value;
	if (width > 0 && height > 0) {
		return { width, height };
	}
	const rect = svg.getBoundingClientRect();
	return { width: rect.width, height: rect.height };
};

/**
 * Inlines the bytes of every resolved `<image>` in an already-built export tree
 * and drops the rest, so the file carries its images rather than blob URLs that
 * name nothing outside the tab.
 *
 * This is the second stage of the export: {@link buildExportSvg} clones and
 * bakes synchronously — which is what lets the caller finish the snapshot
 * before culling resumes — and the bytes, which only a `FileReader` can turn
 * into a `data:` URI, are read here.
 *
 * @param exportSvg - The built export SVG, mutated in place; a live canvas tree would lose its images
 * @param resolveImageBlob - The lookup, or undefined to resolve nothing — every `<image>` is then dropped, the same as one whose file is unresolved
 * @returns Nothing; it settles once every `<image>` is either inlined or gone
 */
export const inlineExportImages = async (
	exportSvg: SVGSVGElement,
	resolveImageBlob: ResolveImageBlob | undefined,
): Promise<void> => {
	for (const image of Array.from(
		exportSvg.querySelectorAll("image[data-image-src]"),
	)) {
		const src = image.getAttribute("data-image-src");
		if (src === null) {
			continue;
		}
		const blob = resolveImageBlob?.(src);
		if (blob === undefined) {
			image.remove();
			continue;
		}
		image.setAttribute("href", await readBlobAsDataUri(blob));
		image.removeAttribute("xlink:href");
		image.removeAttribute("data-image-src");
	}
};

/**
 * Builds a self-contained export SVG from the live Canvas `<svg>` that can be
 * displayed and rasterized in any environment.
 *
 * - Bakes computed paint styles (fill / stroke / opacity) into inline styles
 *   — emotion classes and `var(--jiscribe-*)` do not survive standalone
 * - Removes control overlays (selection handles, ...) and the grid
 * - Converts foreignObject text to native `<text>` — connector labels also get
 *   their box as a `<rect>` (works on GitHub, which sanitizes foreignObject
 *   away). That includes the Markdown body, flattened to plain text; only the
 *   PNG export keeps it as HTML, through a path this function does not offer
 * - Lays a solid background `<rect>`
 * - Writes `title` / `description` as the root's first children, `<title>` then `<desc>`
 * - When `source` is given, embeds the `.jis` in `<metadata>`
 *
 * It stays synchronous so a caller holding the live tree open (viewport culling
 * replaced by the export's render scope) has the whole clone in hand before it
 * yields. The `<image>` bytes
 * are the one thing that cannot be read that way, and are inlined afterwards by
 * {@link inlineExportImages} — until then the clone still carries the live blob
 * URLs.
 */
export const buildExportSvg = (
	svg: SVGSVGElement,
	options: BuildExportSvgOptions = {},
): SVGSVGElement =>
	buildExportSvgWithHtmlOverlays(svg, options, "flatten").exportSvg;

/**
 * {@link buildExportSvg} with the handling of marked HTML overlays chosen. Kept
 * out of the package index, so no caller can build an SVG file holding a
 * foreignObject.
 */
export const buildExportSvgWithHtmlOverlays = (
	svg: SVGSVGElement,
	options: BuildExportSvgOptions,
	htmlOverlays: HtmlOverlayExport,
): HtmlOverlayExportSvg => {
	const cloned = svg.cloneNode(true) as SVGSVGElement;

	// Override the exported region before anything reads cloned.viewBox
	// (the background rect below covers whatever the final viewBox is).
	if (options.viewBox) {
		const { x, y, width, height } = options.viewBox;
		cloned.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
	}

	// Paired first, while the clone still mirrors the live tree one-to-one (later
	// steps mutate the clone's structure).
	const elementPairs = pairExportedElements(svg, cloned);
	bakeComputedStyles(elementPairs);

	// foreignObject → <text> conversion
	const measureContext = createMeasureContext();
	const foreignObjectPairs = elementPairs.filter(isForeignObjectPair);

	// Marked overlays are baked as one batch ahead of the conversion, so the
	// probe host bakeHtmlOverlayStyles adds to the live page restyles it once.
	const htmlOverlayPairs: HtmlOverlayPair[] =
		htmlOverlays === "keep"
			? foreignObjectPairs
					.filter(({ cloned }) => cloned.matches(HTML_OVERLAY_SELECTOR))
					.map(({ live, cloned }) => ({
						liveForeignObject: live,
						clonedForeignObject: cloned,
					}))
			: [];
	bakeHtmlOverlayStyles(htmlOverlayPairs);
	const keptHtmlOverlays: KeptHtmlOverlay[] = htmlOverlayPairs.map(
		({ liveForeignObject, clonedForeignObject }) => ({
			foreignObject: clonedForeignObject,
			plainTextReplacement: foreignObjectToSvgText(
				liveForeignObject,
				clonedForeignObject,
				measureContext,
			),
		}),
	);
	const keptForeignObjects = new Set(
		htmlOverlayPairs.map(({ clonedForeignObject }) => clonedForeignObject),
	);

	for (const {
		live: liveForeignObject,
		cloned: clonedForeignObject,
	} of foreignObjectPairs) {
		if (keptForeignObjects.has(clonedForeignObject)) {
			continue;
		}
		// Connector labels have their own DOM shape (and paint a box), so they
		// take a dedicated converter instead of the text overlay contract.
		const convert = isConnectorLabelForeignObject(clonedForeignObject)
			? connectorLabelToSvgGroup
			: foreignObjectToSvgText;
		const replacement = convert(
			liveForeignObject,
			clonedForeignObject,
			measureContext,
		);
		if (replacement) {
			clonedForeignObject.replaceWith(replacement);
		} else {
			clonedForeignObject.remove();
		}
	}

	// The clone's copies of what the pairing stepped over
	for (const node of Array.from(cloned.querySelectorAll(EXCLUDED_SELECTOR))) {
		node.remove();
	}

	// Fold every group marked "flatten" into its children (the text overlays'
	// wrapper, createFrameObject): its transform is prepended to each child's,
	// which writes exactly what the children would carry with the group's
	// transform on themselves, and the export stays as compact as before.
	for (const group of Array.from(
		cloned.querySelectorAll('[data-canvas-export="flatten"]'),
	)) {
		const groupTransform = group.getAttribute("transform");
		for (const child of Array.from(group.children)) {
			if (groupTransform !== null) {
				const childTransform = child.getAttribute("transform");
				child.setAttribute(
					"transform",
					childTransform === null
						? groupTransform
						: `${groupTransform} ${childTransform}`,
				);
			}
		}
		group.replaceWith(...Array.from(group.childNodes));
	}

	// Lay the background color as a solid rect covering the whole viewBox
	const background =
		options.background ?? getComputedStyle(svg).backgroundColor;
	if (!isTransparentColor(background)) {
		const viewBox = cloned.viewBox.baseVal;
		const backgroundRect = document.createElementNS(SVG_NS, "rect");
		backgroundRect.setAttribute("x", String(viewBox.x));
		backgroundRect.setAttribute("y", String(viewBox.y));
		backgroundRect.setAttribute("width", String(viewBox.width));
		backgroundRect.setAttribute("height", String(viewBox.height));
		backgroundRect.setAttribute("fill", background);
		cloned.insertBefore(backgroundRect, cloned.firstChild);
	}

	// Prepended last, desc before title, so the root opens with <title><desc>
	// whatever was laid above.
	prependTextElement(cloned, "desc", options.description);
	prependTextElement(cloned, "title", options.title);

	// Declare namespaces explicitly since the file is parsed as a standalone document
	cloned.setAttribute("xmlns", SVG_NS);
	cloned.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");

	if (options.source) {
		embedCanvasSource(cloned, options.source);
	}

	return { exportSvg: cloned, keptHtmlOverlays };
};

/**
 * Swaps every kept HTML overlay for the `<text>` it would have become, in place,
 * which is the clone the SVG export would have built. The replacement takes the
 * foreignObject's transform as it stands, since the flatten step rewrote it
 * after the replacement was built.
 *
 * @param keptHtmlOverlays - From {@link buildExportSvgWithHtmlOverlays}; each foreignObject is removed from its clone, and one with no text leaves nothing behind
 */
export const replaceKeptHtmlOverlaysWithText = (
	keptHtmlOverlays: readonly KeptHtmlOverlay[],
): void => {
	for (const { foreignObject, plainTextReplacement } of keptHtmlOverlays) {
		if (plainTextReplacement === null) {
			foreignObject.remove();
			continue;
		}
		const transform = foreignObject.getAttribute("transform");
		if (transform === null) {
			plainTextReplacement.removeAttribute("transform");
		} else {
			plainTextReplacement.setAttribute("transform", transform);
		}
		foreignObject.replaceWith(plainTextReplacement);
	}
};

/** Serializes an SVG element to an XML string (with the XML declaration). */
export const serializeSvg = (svg: SVGSVGElement): string => {
	const xml = new XMLSerializer().serializeToString(svg);
	return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
};

/**
 * {@link buildSizedExportSvgWithHtmlOverlays} with marked HTML overlays
 * flattened to `<text>`, as the SVG file export writes them.
 */
export const buildSizedExportSvg = (
	svg: SVGSVGElement,
	options: BuildExportSvgOptions = {},
): { exportSvg: SVGSVGElement; width: number; height: number } => {
	const { exportSvg, width, height } = buildSizedExportSvgWithHtmlOverlays(
		svg,
		options,
		"flatten",
	);
	return { exportSvg, width, height };
};

/**
 * Builds the sized export SVG plus its logical size. The single place deciding
 * the output dimensions, shared by the SVG export and the PNG rasterizer so the
 * two formats can never diverge in size.
 *
 * The element form exists for the rasterizer, which adds what only a raster
 * needs (the `@font-face` bytes) before serializing; the SVG file export takes
 * {@link buildSizedExportSvgString} and so never carries it. It also stays
 * synchronous, which is what lets both callers finish the clone before their
 * first await — so each of them owes the tree its own
 * {@link inlineExportImages}.
 */
export const buildSizedExportSvgWithHtmlOverlays = (
	svg: SVGSVGElement,
	options: BuildExportSvgOptions,
	htmlOverlays: HtmlOverlayExport,
): HtmlOverlayExportSvg & { width: number; height: number } => {
	// With a fit-to-content viewBox the logical size is the region itself
	// (1 world unit = 1 CSS px); otherwise export at the on-screen size.
	const { width, height } = options.viewBox ?? getSvgSize(svg);
	const built = buildExportSvgWithHtmlOverlays(svg, options, htmlOverlays);
	built.exportSvg.setAttribute("width", String(width));
	built.exportSvg.setAttribute("height", String(height));
	return { ...built, width, height };
};

/**
 * {@link buildSizedExportSvg} with its images inlined and serialized, which is
 * what the SVG file export writes. Only the image bytes are awaited; the clone
 * itself is taken before the first await.
 */
export const buildSizedExportSvgString = async (
	svg: SVGSVGElement,
	options: BuildExportSvgOptions = {},
): Promise<{ svgXml: string; width: number; height: number }> => {
	const { exportSvg, width, height } = buildSizedExportSvg(svg, options);
	await inlineExportImages(exportSvg, options.resolveImageBlob);
	return { svgXml: serializeSvg(exportSvg), width, height };
};
