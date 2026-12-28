// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	type ImageDecodingStub,
	stubImageDecoding,
} from "./support/stubImageDecoding";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../reducer/CanvasActions";
import {
	type PickedImage,
	type PickImage,
	useImagePick,
} from "../useImagePick";

/**
 * What the menu item for adding an image comes to: a placement, a message, or
 * nothing. The decode is stubbed. jsdom lays nothing out, so a client coordinate
 * converts to the world one of the same numbers.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const emptyDoc: CanvasDoc = { version: 1, root: [] };

let imageDecoding: ImageDecodingStub;
beforeEach(() => {
	imageDecoding = stubImageDecoding();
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

/** The canvas with its context menu opened at (120, 80). */
const menuOpenState = (overrides: Partial<CanvasControllerState> = {}) =>
	createTestState(emptyDoc, {
		contextMenuPosition: { clientX: 120, clientY: 80 },
		...overrides,
	});

const pickedImage = (src = "images/a.png", text = "px"): PickedImage => ({
	src,
	blob: new Blob([text]),
});

/** A picker the test answers when it wants to. */
const createHeldPicker = () => {
	let answerPick: (picked: PickedImage | null) => void = () => {};
	const pickImage: PickImage = () =>
		new Promise((resolve) => {
			answerPick = resolve;
		});
	return {
		pickImage,
		answer: (picked: PickedImage | null) => answerPick(picked),
	};
};

type ProbeProps = {
	pickImage: PickImage | undefined;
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
	let addImage: (() => void) | undefined;
	const Probe = ({
		pickImage,
		canvasState,
		docLoadId,
		isImageRegistered,
	}: ProbeProps) => {
		const rootRef = useRef<HTMLDivElement>(null);
		const svgRef = useRef<SVGSVGElement>(null);
		addImage = useImagePick({
			rootRef,
			svgRef,
			pickImage,
			objectMapper: {
				hasType: (type) => type !== "image" || isImageRegistered,
			},
			canvasState,
			docLoadId,
			dispatch,
			adoptImage,
			notifyError,
		});
		return <div ref={rootRef} tabIndex={-1} id="root" />;
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	let props: ProbeProps = {
		pickImage: async () => pickedImage(),
		canvasState: menuOpenState(),
		isImageRegistered: true,
		...initialProps,
	};
	const render = (changes: Partial<ProbeProps> = {}) => {
		props = { ...props, ...changes };
		act(() => root.render(<Probe {...props} />));
	};
	render();
	unmountProbe = () => act(() => root.unmount());
	return {
		dispatched,
		/** The PLACE_IMAGES among what was dispatched. */
		readPlacements: () =>
			dispatched.filter((action) => action.type === "PLACE_IMAGES"),
		notifyError,
		adoptImage,
		render,
		readAddImage: () => addImage,
		pressAddImage: () => act(() => addImage!()),
	};
};

describe("useImagePick", () => {
	it("closes the menu and takes the focus before it asks, then places the file where the menu was opened", async () => {
		const atPick = { dispatchedTypes: [] as string[], focusedId: "" };
		const probe = renderProbe({
			pickImage: async () => {
				atPick.dispatchedTypes = probe.dispatched.map(({ type }) => type);
				atPick.focusedId = document.activeElement?.id ?? "";
				return pickedImage();
			},
		});

		probe.pressAddImage();
		expect(atPick).toEqual({
			dispatchedTypes: ["CLOSE_CONTEXT_MENU"],
			focusedId: "root",
		});
		// The menu and the view as they are by the time the answer is in do not count
		probe.render({ canvasState: createTestState(emptyDoc) });
		await settle();

		expect(probe.readPlacements()).toEqual([
			{
				type: "PLACE_IMAGES",
				images: [
					{ src: "images/a.png", naturalSize: { width: 40, height: 30 } },
				],
				center: { x: 120, y: 80 },
			},
		]);
		expect(probe.adoptImage).toHaveBeenCalledTimes(1);
		const [adoptedSrc, adoptedBlob] = probe.adoptImage.mock.calls[0];
		expect(adoptedSrc).toBe("images/a.png");
		expect(await (adoptedBlob as Blob).text()).toBe("px");
		expect(probe.notifyError).not.toHaveBeenCalled();
	});

	it("does nothing, and says nothing, when the user chose no file", async () => {
		const probe = renderProbe({ pickImage: async () => null });

		probe.pressAddImage();
		await settle();

		expect(probe.readPlacements()).toEqual([]);
		expect(probe.notifyError).not.toHaveBeenCalled();
	});

	it.each<[string, PickImage]>([
		["rejects", () => Promise.reject(new Error("no folder"))],
		[
			"throws",
			() => {
				throw new Error("no picker");
			},
		],
	])("reports a host that %s", async (_name, pickImage) => {
		const probe = renderProbe({ pickImage });

		probe.pressAddImage();
		await settle();

		expect(probe.readPlacements()).toEqual([]);
		expect(probe.notifyError.mock.calls).toEqual([["imagePlaceError"]]);
	});

	it.each([
		["does not decode", pickedImage("a.png", "broken")],
		["is of no kind an image object may name", pickedImage("a.heic")],
	])("reports a file that %s", async (_name, picked) => {
		imageDecoding.undecodableTexts.add("broken");
		const probe = renderProbe({ pickImage: async () => picked });

		probe.pressAddImage();
		await settle();

		expect(probe.readPlacements()).toEqual([]);
		expect(probe.notifyError.mock.calls).toEqual([["imageUnsupported"]]);
	});

	it("types the bytes by the src's extension, whatever type the host gave", async () => {
		const probe = renderProbe({
			pickImage: async () => ({
				src: "a.svg",
				blob: new Blob(["<svg/>"], { type: "application/octet-stream" }),
			}),
		});

		probe.pressAddImage();
		await settle();

		expect(imageDecoding.decodedTypes).toEqual(["image/svg+xml"]);
	});

	it("lets the file go when another document was loaded meanwhile", async () => {
		const picker = createHeldPicker();
		const probe = renderProbe({
			pickImage: picker.pickImage,
			docLoadId: "first",
		});

		probe.pressAddImage();
		probe.render({ docLoadId: "second" });
		picker.answer(pickedImage());
		await settle();

		expect(probe.readPlacements()).toEqual([]);
		expect(probe.notifyError).not.toHaveBeenCalled();
	});

	it.each([
		["took pickImage away", false],
		["took pickImage away and gave one back", true],
	])(
		"lets the file go when the host %s meanwhile",
		async (_name, isGivenBack) => {
			const picker = createHeldPicker();
			const probe = renderProbe({ pickImage: picker.pickImage });

			probe.pressAddImage();
			probe.render({ pickImage: undefined });
			if (isGivenBack) {
				probe.render({ pickImage: picker.pickImage });
			}
			picker.answer(pickedImage());
			await settle();

			expect(probe.readPlacements()).toEqual([]);
			expect(probe.notifyError).not.toHaveBeenCalled();
		},
	);

	it("says nothing of an answer that comes after the canvas went away", async () => {
		const picker = createHeldPicker();
		const probe = renderProbe({ pickImage: picker.pickImage });

		probe.pressAddImage();
		unmountProbe();
		picker.answer(pickedImage("a.heic"));
		await settle();

		expect(probe.notifyError).not.toHaveBeenCalled();
	});

	it("places the file although the host passed another function meanwhile", async () => {
		const picker = createHeldPicker();
		const probe = renderProbe({ pickImage: picker.pickImage });

		probe.pressAddImage();
		probe.render({ pickImage: async () => null });
		picker.answer(pickedImage());
		await settle();

		expect(probe.readPlacements()).toHaveLength(1);
	});

	it("reports a file chosen only after the canvas went view-only", async () => {
		const picker = createHeldPicker();
		const probe = renderProbe({ pickImage: picker.pickImage });

		probe.pressAddImage();
		probe.render({
			canvasState: createTestState(emptyDoc, { previewOwner: "host" }),
		});
		picker.answer(pickedImage());
		await settle();

		expect(probe.readPlacements()).toEqual([]);
		expect(probe.notifyError.mock.calls).toEqual([["imagePlaceError"]]);
	});

	it("holds the placement back until the pointer is let go", async () => {
		const probe = renderProbe();

		probe.pressAddImage();
		probe.render({
			canvasState: createTestState(emptyDoc, { isPressHeld: true }),
		});
		await settle();
		expect(probe.readPlacements()).toEqual([]);

		probe.render({ canvasState: createTestState(emptyDoc) });
		await settle();
		expect(probe.readPlacements()).toHaveLength(1);
	});

	it("answers both of two pickers open at once", async () => {
		const firstPicker = createHeldPicker();
		const secondPicker = createHeldPicker();
		const probe = renderProbe({ pickImage: firstPicker.pickImage });

		probe.pressAddImage();
		probe.render({ pickImage: secondPicker.pickImage });
		probe.pressAddImage();
		secondPicker.answer(pickedImage("second.png"));
		firstPicker.answer(pickedImage("first.png"));
		await settle();

		expect(probe.readPlacements()).toHaveLength(2);
	});

	it("offers nothing to run without a pickImage or without the image type", () => {
		expect(
			renderProbe({ pickImage: undefined }).readAddImage(),
		).toBeUndefined();
		unmountProbe();
		expect(
			renderProbe({ isImageRegistered: false }).readAddImage(),
		).toBeUndefined();
		unmountProbe();
		expect(renderProbe().readAddImage()).toBeDefined();
	});
});
