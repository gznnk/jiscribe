// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import {
	buildExportSvg,
	buildExportSvgWithHtmlOverlays,
	inlineExportImages,
	serializeSvg,
} from "../buildExportSvg";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * A live canvas SVG holding one content group with one shape in it. The hiding
 * is a class rule, the way ContentGroup's emotion class does it — an inline
 * style would be copied by cloneNode and prove nothing about the export.
 */
const mountCanvasSvg = (isContentHidden: boolean): SVGSVGElement => {
	const style = document.createElement("style");
	style.textContent = ".content-hidden { visibility: hidden; }";
	document.head.append(style);
	const svg = document.createElementNS(SVG_NS, "svg");
	svg.setAttribute("width", "400");
	svg.setAttribute("height", "300");
	svg.setAttribute("viewBox", "0 0 400 300");
	const contentGroup = document.createElementNS(SVG_NS, "g");
	if (isContentHidden) {
		contentGroup.setAttribute("class", "content-hidden");
	}
	const rect = document.createElementNS(SVG_NS, "rect");
	rect.setAttribute("width", "100");
	rect.setAttribute("height", "50");
	contentGroup.append(rect);
	svg.append(contentGroup);
	document.body.append(svg);
	return svg;
};

/**
 * jsdom has no 2D context, which buildExportSvg acquires up front to measure the
 * text it converts; nothing here holds any, so a bare stand-in is enough.
 */
const stubMeasureContext = (): void => {
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
		measureText: () => ({ width: 0 }),
	} as unknown as CanvasRenderingContext2D);
};

afterEach(() => {
	document.head.innerHTML = "";
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

describe("buildExportSvg while the font gate hides the scene", () => {
	it("draws the content, so an export taken before the faces land is not blank", () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvg(true);
		expect(getComputedStyle(liveSvg.querySelector("g")!).visibility).toBe(
			"hidden",
		);

		const exported = buildExportSvg(liveSvg);

		const contentGroup = exported.querySelector("g");
		expect(contentGroup?.hasAttribute("class")).toBe(false);
		expect(contentGroup?.style.visibility).toBe("");
		expect(contentGroup?.querySelector("rect")).not.toBeNull();
	});
});

describe("buildExportSvg over a group marked to flatten", () => {
	it("folds the group's transform into each child and drops the group", () => {
		stubMeasureContext();
		const svg = document.createElementNS(SVG_NS, "svg");
		svg.setAttribute("viewBox", "0 0 400 300");
		const group = document.createElementNS(SVG_NS, "g");
		group.setAttribute("transform", "matrix(1, 0, 0, 1, 120, 80)");
		group.setAttribute("data-canvas-export", "flatten");
		const placed = document.createElementNS(SVG_NS, "rect");
		placed.setAttribute("id", "placed");
		placed.setAttribute("transform", "translate(-80 -40)");
		const unplaced = document.createElementNS(SVG_NS, "circle");
		group.append(placed, unplaced);
		svg.append(group);
		document.body.append(svg);

		const exported = buildExportSvg(svg);

		expect(exported.querySelector('[data-canvas-export="flatten"]')).toBeNull();
		expect(exported.querySelector("#placed")?.getAttribute("transform")).toBe(
			"matrix(1, 0, 0, 1, 120, 80) translate(-80 -40)",
		);
		expect(exported.querySelector("circle")?.getAttribute("transform")).toBe(
			"matrix(1, 0, 0, 1, 120, 80)",
		);
		expect(exported.querySelector("#placed")?.parentElement).toBe(exported);
	});
});

describe("buildExportSvg over what is opted out of it", () => {
	/** A text overlay in the TextOverlayFrame shape: `foreignObject > wrapper > content`. */
	const createTextOverlay = (text: string, x: number): Element => {
		const foreignObject = document.createElementNS(SVG_NS, "foreignObject");
		foreignObject.setAttribute("x", String(x));
		foreignObject.setAttribute("width", "100");
		foreignObject.setAttribute("height", "50");
		const wrapper = document.createElement("div");
		wrapper.style.alignItems = "center";
		const content = document.createElement("div");
		content.textContent = text;
		wrapper.append(content);
		foreignObject.append(wrapper);
		return foreignObject;
	};

	/**
	 * A live canvas SVG drawing an excluded group (a shape in a group of its own
	 * and a text) ahead of a green shape and its text.
	 */
	const mountWithExcludedGroup = (): {
		svg: SVGSVGElement;
		excluded: Element;
	} => {
		const style = document.createElement("style");
		style.textContent = ".green { fill: rgb(0, 128, 0); }";
		document.head.append(style);
		const svg = document.createElementNS(SVG_NS, "svg");
		svg.setAttribute("viewBox", "0 0 400 300");
		const excluded = document.createElementNS(SVG_NS, "g");
		excluded.setAttribute("data-canvas-export", "exclude");
		const inner = document.createElementNS(SVG_NS, "g");
		inner.append(document.createElementNS(SVG_NS, "rect"));
		excluded.append(inner, createTextOverlay("left out", 10));
		const shape = document.createElementNS(SVG_NS, "circle");
		shape.setAttribute("class", "green");
		svg.append(excluded, shape, createTextOverlay("drawn", 200));
		document.body.append(svg);
		return { svg, excluded };
	};

	it("reads no computed style of an excluded element or of anything in it", () => {
		stubMeasureContext();
		const { svg, excluded } = mountWithExcludedGroup();
		const readComputedStyle = vi.spyOn(window, "getComputedStyle");

		buildExportSvg(svg);

		const readElements = readComputedStyle.mock.calls.map(
			([element]) => element,
		);
		expect(readElements).toContain(svg.querySelector("circle"));
		expect(
			readElements.filter((element) => excluded.contains(element)),
		).toEqual([]);
	});

	it("still gives what follows an excluded subtree its own styles and text", () => {
		stubMeasureContext();
		const { svg } = mountWithExcludedGroup();

		const exported = buildExportSvg(svg);

		expect(exported.querySelector('[data-canvas-export="exclude"]')).toBeNull();
		expect(exported.querySelector("circle")?.style.fill).toBe("rgb(0, 128, 0)");
		const texts = [...exported.querySelectorAll("text")];
		expect(texts.map((text) => text.textContent)).toEqual(["drawn"]);
		expect(texts[0].querySelector("tspan")?.getAttribute("x")).toBe("250");
	});

	it("keeps the marked HTML overlay after an excluded one, and only that", () => {
		stubMeasureContext();
		const { svg } = mountWithExcludedGroup();
		for (const foreignObject of svg.querySelectorAll("foreignObject")) {
			foreignObject.setAttribute("data-canvas-export", "html");
		}

		const { exportSvg, keptHtmlOverlays } = buildExportSvgWithHtmlOverlays(
			svg,
			{},
			"keep",
		);

		expect(
			keptHtmlOverlays.map(({ foreignObject }) => foreignObject.textContent),
		).toEqual(["drawn"]);
		expect(exportSvg.contains(keptHtmlOverlays[0].foreignObject)).toBe(true);
	});
});

/** A live canvas SVG holding one image object, drawn from a blob URL. */
const mountCanvasSvgWithImage = (src: string): SVGSVGElement => {
	const svg = document.createElementNS(SVG_NS, "svg");
	svg.setAttribute("viewBox", "0 0 400 300");
	const image = document.createElementNS(SVG_NS, "image");
	image.setAttribute("href", "blob:stub/0");
	image.setAttribute("data-image-src", src);
	image.setAttribute("width", "200");
	image.setAttribute("height", "120");
	svg.append(image);
	document.body.append(svg);
	return svg;
};

describe("inlineExportImages", () => {
	it("carries the bytes of a resolved image instead of its blob URL", async () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvgWithImage("images/logo.png");
		const logo = new Blob([Uint8Array.of(0, 0, 0)], { type: "image/png" });

		const exported = buildExportSvg(liveSvg);
		await inlineExportImages(exported, (src) =>
			src === "images/logo.png" ? logo : undefined,
		);

		const image = exported.querySelector("image");
		expect(image?.getAttribute("href")).toBe("data:image/png;base64,AAAA");
		// The marker is the live DOM's own; an exported file has no use for it.
		expect(image?.hasAttribute("data-image-src")).toBe(false);
	});

	it("names a typeless blob as octet-stream, the File API's own substitute", async () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvgWithImage("images/logo.png");

		const exported = buildExportSvg(liveSvg);
		await inlineExportImages(exported, () => new Blob([Uint8Array.of(0)]));

		expect(exported.querySelector("image")?.getAttribute("href")).toBe(
			"data:application/octet-stream;base64,AA==",
		);
	});

	it("drops an image whose file the lookup does not know", async () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvgWithImage("images/logo.png");

		const exported = buildExportSvg(liveSvg);
		await inlineExportImages(exported, () => undefined);

		expect(exported.querySelector("image")).toBeNull();
	});

	it("drops every image when no lookup is passed at all", async () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvgWithImage("images/logo.png");

		const exported = buildExportSvg(liveSvg);
		await inlineExportImages(exported, undefined);

		expect(exported.querySelector("image")).toBeNull();
		expect(exported.outerHTML).not.toContain("blob:");
	});

	it("leaves the images alone until it runs, so the clone itself is synchronous", () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvgWithImage("images/logo.png");

		const exported = buildExportSvg(liveSvg);

		expect(exported.querySelector("image")?.getAttribute("href")).toBe(
			"blob:stub/0",
		);
	});
});

describe("buildExportSvg background", () => {
	it.each(["rgba(255, 255, 255, 0)", "rgb(0 0 0 / 0)", "#ffffff00", ""])(
		"lays no background rect for %j, which paints nothing",
		(background) => {
			stubMeasureContext();
			const liveSvg = mountCanvasSvg(false);

			const exported = buildExportSvg(liveSvg, { background });

			expect(exported.firstElementChild?.tagName).toBe("g");
		},
	);

	it("lays a rect of the color over the whole viewBox for an opaque one", () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvg(false);

		const exported = buildExportSvg(liveSvg, { background: "#ffffff" });

		const backgroundRect = exported.firstElementChild;
		expect(backgroundRect?.tagName).toBe("rect");
		expect(backgroundRect?.getAttribute("fill")).toBe("#ffffff");
		expect(backgroundRect?.getAttribute("width")).toBe("400");
		expect(backgroundRect?.getAttribute("height")).toBe("300");
	});
});

describe("buildExportSvg with a title and description", () => {
	it("opens the root with <title> then <desc>, ahead of the background rect", () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvg(false);

		const exported = buildExportSvg(liveSvg, {
			title: "Overview",
			description: "line 1\nline 2",
			background: "#ffffff",
		});

		const [first, second, third] = Array.from(exported.children);
		expect(first.tagName).toBe("title");
		expect(first.textContent).toBe("Overview");
		expect(second.tagName).toBe("desc");
		expect(second.textContent).toBe("line 1\nline 2");
		expect(third.tagName).toBe("rect");
	});

	it("escapes markup in the text rather than writing it as elements", () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvg(false);

		const xml = serializeSvg(
			buildExportSvg(liveSvg, {
				title: "<b>A & B</b>",
				background: "transparent",
			}),
		);

		expect(xml).toContain("<title>&lt;b&gt;A &amp; B&lt;/b&gt;</title>");
	});

	it("writes neither element for an absent or empty text", () => {
		stubMeasureContext();
		const liveSvg = mountCanvasSvg(false);

		const exported = buildExportSvg(liveSvg, {
			title: "",
			background: "transparent",
		});

		expect(exported.querySelector("title")).toBeNull();
		expect(exported.querySelector("desc")).toBeNull();
	});
});
