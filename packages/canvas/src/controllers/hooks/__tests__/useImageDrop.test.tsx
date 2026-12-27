// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../reducer/CanvasActions";
import { type FindImageSrc, useImageDrop } from "../useImageDrop";

/**
 * What a dropped file becomes: a placement, a message, or nothing. jsdom has no
 * object URLs and decodes no image, so both are stubbed; where the drop lands is
 * read off the canvas's client coordinates, jsdom laying nothing out.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const emptyDoc: CanvasDoc = { version: 1, root: [] };

/** Contents of files the stubbed decode refuses, as a browser refuses broken bytes. */
let undecodableTexts: Set<string>;
/** The MIME types of the Blobs decoded. */
let decodedTypes: string[];

beforeEach(() => {
	undecodableTexts = new Set();
	decodedTypes = [];
	const blobByObjectUrl = new Map<string, Blob>();
	URL.createObjectURL = vi.fn((blob: Blob) => {
		const objectUrl = `blob:stub/${blobByObjectUrl.size}`;
		blobByObjectUrl.set(objectUrl, blob);
		return objectUrl;
	});
	URL.revokeObjectURL = vi.fn();
	HTMLImageElement.prototype.decode = async function (
		this: HTMLImageElement,
	): Promise<void> {
		const blob = blobByObjectUrl.get(this.src)!;
		decodedTypes.push(blob.type);
		if (undecodableTexts.has(await blob.text())) {
			throw new DOMException("The source image cannot be decoded.");
		}
		Object.defineProperties(this, {
			naturalWidth: { value: 40 },
			naturalHeight: { value: 30 },
		});
	};
});

let unmountProbe = () => {};
afterEach(() => {
	unmountProbe();
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

const settle = async (): Promise<void> => {
	for (let flush = 0; flush < 10; flush++) {
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	}
};

type ProbeProps = {
	findImageSrc: FindImageSrc | undefined;
	canvasState: CanvasControllerState;
	docLoadId?: string;
	isImageRegistered: boolean;
};

const renderProbe = (initialProps: Partial<ProbeProps> = {}) => {
	const dispatched: CanvasAction[] = [];
	const dispatch = (action: CanvasAction) => {
		dispatched.push(action);
	};
	const notifyError = vi.fn();
	const adoptImage = vi.fn();
	const Probe = ({
		findImageSrc,
		canvasState,
		docLoadId,
		isImageRegistered,
	}: ProbeProps) => {
		const rootRef = useRef<HTMLDivElement>(null);
		const canvasRef = useRef<HTMLDivElement>(null);
		const svgRef = useRef<SVGSVGElement>(null);
		useImageDrop({
			rootRef,
			canvasRef,
			svgRef,
			findImageSrc,
			objectMapper: {
				hasType: (type) => type !== "image" || isImageRegistered,
			},
			canvasState,
			docLoadId,
			dispatch,
			adoptImage,
			notifyError,
		});
		return (
			<div ref={rootRef} tabIndex={-1} id="root">
				<div id="toolbar" />
				<div ref={canvasRef} id="canvas" />
			</div>
		);
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	let props: ProbeProps = {
		findImageSrc: async (file) => `images/${file.name}`,
		canvasState: createTestState(emptyDoc),
		isImageRegistered: true,
		...initialProps,
	};
	const render = (changes: Partial<ProbeProps> = {}) => {
		props = { ...props, ...changes };
		act(() => root.render(<Probe {...props} />));
	};
	render();
	unmountProbe = () => act(() => root.unmount());
	return { dispatched, notifyError, adoptImage, render };
};

/** Fires a drag event carrying `files` and returns it, for what became of it. */
const fireDrag = (
	type: "dragenter" | "dragover" | "drop",
	targetId: string,
	files: File[],
) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX: 120,
		clientY: 80,
	});
	const dataTransfer = {
		types: files.length > 0 ? ["Files"] : ["text/plain"],
		items: files.map((file) => ({ kind: "file", type: file.type })),
		files,
		dropEffect: "initial",
	};
	Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
	act(() => {
		document.getElementById(targetId)!.dispatchEvent(event);
	});
	return { isClaimed: event.defaultPrevented, dataTransfer };
};

const pngFile = (name = "a.png", text = "px") =>
	new File([text], name, { type: "image/png" });

const viewOnlyState = () => createTestState(emptyDoc, { previewOwner: "host" });

describe("useImageDrop", () => {
	it("places a dropped image where it was dropped, under the src the host gives", async () => {
		const { dispatched, adoptImage, notifyError } = renderProbe();

		const { isClaimed } = fireDrag("drop", "canvas", [pngFile()]);
		await settle();

		expect(isClaimed).toBe(true);
		expect(dispatched).toEqual([
			{
				type: "PLACE_IMAGES",
				images: [
					{ src: "images/a.png", naturalSize: { width: 40, height: 30 } },
				],
				center: { x: 120, y: 80 },
			},
		]);
		expect(adoptImage).toHaveBeenCalledTimes(1);
		const [adoptedSrc, adoptedBlob] = adoptImage.mock.calls[0];
		expect(adoptedSrc).toBe("images/a.png");
		expect(await (adoptedBlob as Blob).text()).toBe("px");
		expect(notifyError).not.toHaveBeenCalled();
		expect(document.activeElement?.id).toBe("root");
	});

	it("leaves a drag alone on a canvas without the image type", async () => {
		const { dispatched, notifyError } = renderProbe({
			isImageRegistered: false,
		});

		expect(fireDrag("dragover", "canvas", [pngFile()]).isClaimed).toBe(false);
		expect(fireDrag("drop", "canvas", [pngFile()]).isClaimed).toBe(false);
		await settle();

		expect(dispatched).toEqual([]);
		expect(notifyError).not.toHaveBeenCalled();
	});

	it("types the bytes by the file's extension where the system gave no type", async () => {
		const { dispatched } = renderProbe();

		fireDrag("drop", "canvas", [new File(["<svg/>"], "a.svg")]);
		await settle();

		expect(decodedTypes).toEqual(["image/svg+xml"]);
		expect(dispatched).toHaveLength(1);
	});

	it("claims an image over the canvas as a copy", () => {
		renderProbe();

		const { isClaimed, dataTransfer } = fireDrag("dragover", "canvas", [
			pngFile(),
		]);

		expect(isClaimed).toBe(true);
		expect(dataTransfer.dropEffect).toBe("copy");
	});

	it.each([
		["over the chrome", "toolbar", () => createTestState(emptyDoc)],
		["in preview", "canvas", viewOnlyState],
	])(
		"claims an image %s only to refuse it",
		async (_name, targetId, createState) => {
			const { dispatched, notifyError } = renderProbe({
				canvasState: createState(),
			});

			const over = fireDrag("dragover", targetId, [pngFile()]);
			const drop = fireDrag("drop", targetId, [pngFile()]);
			await settle();

			expect(over.isClaimed).toBe(true);
			expect(over.dataTransfer.dropEffect).toBe("none");
			expect(drop.isClaimed).toBe(true);
			expect(dispatched).toEqual([]);
			expect(notifyError).not.toHaveBeenCalled();
		},
	);

	it("leaves a drag that brings no image alone", () => {
		renderProbe();
		const pdfFile = new File(["pdf"], "a.pdf", { type: "application/pdf" });

		expect(fireDrag("dragover", "canvas", [pdfFile]).isClaimed).toBe(false);
		expect(fireDrag("drop", "canvas", [pdfFile]).isClaimed).toBe(false);
		expect(fireDrag("dragover", "canvas", []).isClaimed).toBe(false);
	});

	it("leaves every drag alone without a findImageSrc", () => {
		renderProbe({ findImageSrc: undefined });

		expect(fireDrag("dragover", "canvas", [pngFile()]).isClaimed).toBe(false);
		expect(fireDrag("drop", "canvas", [pngFile()]).isClaimed).toBe(false);
	});

	it("places what it can of a drop and says why the rest is not placed", async () => {
		undecodableTexts.add("broken");
		const { dispatched, notifyError } = renderProbe({
			findImageSrc: async (file) => {
				if (file.name === "unreachable.png") {
					throw new Error("the host is gone");
				}
				return file.name === "elsewhere.png" ? null : file.name;
			},
		});

		fireDrag("drop", "canvas", [
			pngFile("broken.png", "broken"),
			pngFile("photo.heic"),
			pngFile("elsewhere.png"),
			pngFile("unreachable.png"),
			pngFile("first.png"),
			pngFile("second.png"),
		]);
		await settle();

		expect(notifyError.mock.calls.flat()).toEqual([
			"imageDropUnsupported",
			"imageDropUnsupported",
			"imageDropNotInFolder",
			"imageDropError",
		]);
		expect(dispatched).toHaveLength(1);
		expect(dispatched[0]).toMatchObject({
			images: [{ src: "first.png" }, { src: "second.png" }],
		});
	});

	it("reports a file that can no longer be read", async () => {
		const { dispatched, notifyError } = renderProbe();
		const goneFile = pngFile();
		goneFile.arrayBuffer = () => Promise.reject(new DOMException("gone"));

		fireDrag("drop", "canvas", [goneFile]);
		await settle();

		expect(notifyError).toHaveBeenCalledWith("imageDropError");
		expect(dispatched).toEqual([]);
	});

	it("holds the placement back until the pointer is let go", async () => {
		const { dispatched, render } = renderProbe();

		fireDrag("drop", "canvas", [pngFile()]);
		render({ canvasState: createTestState(emptyDoc, { isPressHeld: true }) });
		await settle();
		expect(dispatched).toEqual([]);

		render({ canvasState: createTestState(emptyDoc) });
		await settle();
		expect(dispatched).toHaveLength(1);
	});

	it("lets the images go when another document was loaded meanwhile", async () => {
		const { dispatched, notifyError, render } = renderProbe({
			docLoadId: "first",
			findImageSrc: async () => null,
		});
		fireDrag("drop", "canvas", [pngFile()]);
		render({ docLoadId: "second" });
		await settle();

		expect(dispatched).toEqual([]);
		expect(notifyError).not.toHaveBeenCalled();
	});

	it("lets go of images held back when another document is loaded", async () => {
		const { dispatched, notifyError, render } = renderProbe({
			docLoadId: "first",
			canvasState: createTestState(emptyDoc, { isPressHeld: true }),
		});
		fireDrag("drop", "canvas", [pngFile()]);
		await settle();
		render({ docLoadId: "second", canvasState: createTestState(emptyDoc) });
		await settle();

		expect(dispatched).toEqual([]);
		expect(notifyError).not.toHaveBeenCalled();
	});

	it("reports images found only after the canvas went view-only", async () => {
		const { dispatched, notifyError, render } = renderProbe();
		fireDrag("drop", "canvas", [pngFile()]);
		render({ canvasState: viewOnlyState() });
		await settle();

		expect(dispatched).toEqual([]);
		expect(notifyError).toHaveBeenCalledWith("imageDropError");
	});
});
