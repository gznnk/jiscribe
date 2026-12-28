// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ResolvedImage } from "../../../rendering/objects/ResolvedImagesContext";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import type { ResolveImage } from "../useDocImages";
import { useDocImages } from "../useDocImages";
import { createEmbeddedCanvasContentCache } from "../utils/createEmbeddedCanvasContentCache";

/**
 * The resolving side of the image shape. jsdom has no object URLs and decodes no
 * image, so both are stubbed and recorded: what is under test is which `src` is
 * asked for, what a rejection or an undecodable file becomes, and that a URL is
 * handed back when the document stops naming the file.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { readContent: readEmbeddedCanvasContent } =
	createEmbeddedCanvasContentCache(createTestRegistries());

/**
 * Lets every pending turn run inside act. A resolution goes through the host's
 * promise, then the decode, then the state update — more turns than one flush
 * covers, and a resolution settling after a test has ended would land in the
 * next one's stubs.
 */
const settleResolutions = async (): Promise<void> => {
	for (let flush = 0; flush < 10; flush++) {
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	}
};

const image = (id: string, src: string): ObjectState =>
	({ id, type: "image", src }) as unknown as ObjectState;

const objectsOf = (...sources: string[]): Record<string, ObjectState> =>
	Object.fromEntries(
		sources.map((src, index) => [`i${index}`, image(`i${index}`, src)]),
	);

let createdObjectUrls: string[] = [];
let revokedObjectUrls: string[] = [];
/** The blob each stub URL was made from, which the stubbed decode judges by. */
let blobByObjectUrl = new Map<string, Blob>();
/** Bytes the stubbed decode refuses, as a browser refuses a file that is no image. */
let undecodableBlobs = new Set<Blob>();
/** Set by a test to hold decodes back; each one waits for the promise it returns. */
let holdDecode: (() => Promise<void>) | null = null;

beforeEach(() => {
	createdObjectUrls = [];
	revokedObjectUrls = [];
	blobByObjectUrl = new Map();
	undecodableBlobs = new Set();
	holdDecode = null;
	let nextUrlIndex = 0;
	// jsdom has none of the three, so they are installed rather than spied on.
	URL.createObjectURL = vi.fn((blob: Blob) => {
		const objectUrl = `blob:stub/${nextUrlIndex++}`;
		createdObjectUrls.push(objectUrl);
		blobByObjectUrl.set(objectUrl, blob);
		return objectUrl;
	});
	URL.revokeObjectURL = vi.fn((objectUrl: string) => {
		revokedObjectUrls.push(objectUrl);
	});
	HTMLImageElement.prototype.decode = async function (
		this: HTMLImageElement,
	): Promise<void> {
		const blob = blobByObjectUrl.get(this.src);
		await holdDecode?.();
		if (blob === undefined || undecodableBlobs.has(blob)) {
			throw new DOMException("The source image cannot be decoded.");
		}
	};
});

afterEach(() => {
	vi.restoreAllMocks();
});

/** Mounts the hook, exposing its latest lookup and a way to swap the document. */
const renderHook = (
	initialObjects: Record<string, ObjectState>,
	resolveImage: ResolveImage | undefined,
) => {
	let latestLookup: (src: string) => ResolvedImage = () => ({
		status: "loading",
	});
	let latestAdoptImage: (src: string, blob: Blob) => void = () => {};
	let swapObjects: (objects: Record<string, ObjectState>) => void = () => {};
	const Probe = ({ objects }: { objects: Record<string, ObjectState> }) => {
		const [currentObjects, setObjects] = useState(objects);
		swapObjects = setObjects;
		const docImages = useDocImages(
			currentObjects,
			resolveImage,
			readEmbeddedCanvasContent,
		);
		latestLookup = docImages.lookupResolvedImage;
		latestAdoptImage = docImages.adoptImage;
		return null;
	};
	const root = createRoot(document.createElement("div"));
	act(() => root.render(<Probe objects={initialObjects} />));
	return {
		lookup: (src: string) => latestLookup(src),
		setObjects: (objects: Record<string, ObjectState>) =>
			act(() => swapObjects(objects)),
		/** Adopts the bytes in the same update that swaps the document, as a drop does. */
		adoptAndSetObjects: (
			src: string,
			blob: Blob,
			objects: Record<string, ObjectState>,
		) =>
			act(() => {
				latestAdoptImage(src, blob);
				swapObjects(objects);
			}),
		unmount: () => act(() => root.unmount()),
	};
};

describe("useDocImages", () => {
	it("reports a resolved file as ready, with both a blob URL and its bytes", async () => {
		const pixels = new Blob(["px"], { type: "image/png" });
		const resolveImage = vi.fn(async () => pixels);
		const probe = renderHook(objectsOf("ok.png"), resolveImage);

		expect(probe.lookup("ok.png")).toEqual({ status: "loading" });

		await settleResolutions();

		expect(resolveImage).toHaveBeenCalledTimes(1);
		expect(resolveImage).toHaveBeenCalledWith("ok.png");
		const resolved = probe.lookup("ok.png");
		expect(resolved.status).toBe("ready");
		if (resolved.status === "ready") {
			expect(resolved.objectUrl).toBe(createdObjectUrls[0]);
			expect(resolved.blob).toBe(pixels);
		}
		probe.unmount();
	});

	it("reports a rejected file as an error and makes no object URL for it", async () => {
		const resolveImage = vi.fn(() => Promise.reject(new Error("missing")));
		const probe = renderHook(objectsOf("gone.png"), resolveImage);

		await settleResolutions();

		expect(probe.lookup("gone.png")).toEqual({ status: "error" });
		expect(createdObjectUrls).toEqual([]);
		probe.unmount();
	});

	it("reports bytes that do not decode as an error, revoking the URL made to try them", async () => {
		const notAnImage = new Blob(["not a png"], { type: "image/png" });
		undecodableBlobs.add(notAnImage);
		const resolveImage = vi.fn(async () => notAnImage);
		const probe = renderHook(objectsOf("broken.png"), resolveImage);

		await settleResolutions();

		expect(probe.lookup("broken.png")).toEqual({ status: "error" });
		expect(createdObjectUrls).toHaveLength(1);
		expect(revokedObjectUrls).toEqual(createdObjectUrls);
		probe.unmount();
	});

	it("stays loading while the bytes decode, then discards a decode whose src was dropped", async () => {
		let releaseDecode: () => void = () => {};
		holdDecode = () =>
			new Promise<void>((resolve) => {
				releaseDecode = resolve;
			});
		const resolveImage = vi.fn(async () => new Blob(["px"]));
		const probe = renderHook(objectsOf("slow.png"), resolveImage);
		await settleResolutions();

		expect(createdObjectUrls).toHaveLength(1);
		expect(probe.lookup("slow.png")).toEqual({ status: "loading" });

		holdDecode = null;
		probe.setObjects(objectsOf("other.png"));
		await settleResolutions();
		releaseDecode();
		await settleResolutions();

		const [slowObjectUrl, otherObjectUrl] = createdObjectUrls;
		expect(probe.lookup("slow.png")).toEqual({ status: "loading" });
		expect(revokedObjectUrls).toEqual([slowObjectUrl]);
		expect(probe.lookup("other.png")).toEqual(
			expect.objectContaining({ status: "ready", objectUrl: otherObjectUrl }),
		);
		probe.unmount();
	});

	it("revokes the URL of a decode that finishes after the canvas went away", async () => {
		let releaseDecode: () => void = () => {};
		holdDecode = () =>
			new Promise<void>((resolve) => {
				releaseDecode = resolve;
			});
		const resolveImage = vi.fn(async () => new Blob(["px"]));
		const probe = renderHook(objectsOf("slow.png"), resolveImage);
		await settleResolutions();
		expect(createdObjectUrls).toHaveLength(1);

		probe.unmount();
		releaseDecode();
		await settleResolutions();

		expect(revokedObjectUrls).toEqual(createdObjectUrls);
	});

	it("leaves every src loading when there is no resolver", async () => {
		const probe = renderHook(objectsOf("ok.png"), undefined);

		await settleResolutions();

		expect(probe.lookup("ok.png")).toEqual({ status: "loading" });
		probe.unmount();
	});

	it("asks for each src once, however many objects draw it", async () => {
		const resolveImage = vi.fn(async () => new Blob(["px"]));
		const probe = renderHook(objectsOf("ok.png", "ok.png"), resolveImage);

		await settleResolutions();
		// A new objects map naming the same file must not re-ask either.
		probe.setObjects(objectsOf("ok.png", "ok.png"));
		await settleResolutions();

		expect(resolveImage).toHaveBeenCalledTimes(1);
		probe.unmount();
	});

	it("revokes the blob URL of a src the document stops drawing", async () => {
		const resolveImage = vi.fn(async () => new Blob(["px"]));
		const probe = renderHook(objectsOf("ok.png"), resolveImage);
		await settleResolutions();
		const objectUrl = createdObjectUrls[0];

		probe.setObjects(objectsOf("other.png"));
		await settleResolutions();

		expect(revokedObjectUrls).toContain(objectUrl);
		expect(probe.lookup("ok.png")).toEqual({ status: "loading" });
		expect(resolveImage).toHaveBeenCalledTimes(2);
		probe.unmount();
	});

	it("revokes what it holds when the canvas goes away", async () => {
		const resolveImage = vi.fn(async () => new Blob(["px"]));
		const probe = renderHook(objectsOf("ok.png"), resolveImage);
		await settleResolutions();

		probe.unmount();

		expect(revokedObjectUrls).toEqual(createdObjectUrls);
	});

	it("settles as error a resolver that throws synchronously", async () => {
		const resolveImage = vi.fn((): Promise<Blob> => {
			throw new Error("no reader");
		});
		// A throw escaping the effect would take the render down with it, so the
		// mount inside renderHook is half of what this asserts.
		const probe = renderHook(objectsOf("boom.png"), resolveImage);

		await settleResolutions();

		expect(probe.lookup("boom.png")).toEqual({ status: "error" });
		expect(createdObjectUrls).toEqual([]);
		probe.unmount();
	});

	it("discards a resolution whose src the document dropped, revoking its URL", async () => {
		let releaseSlowBlob: (blob: Blob) => void = () => {};
		const resolveImage = vi.fn(
			(src: string) =>
				new Promise<Blob>((resolve) => {
					if (src === "slow.png") {
						releaseSlowBlob = resolve;
					} else {
						resolve(new Blob(["px"]));
					}
				}),
		);
		const probe = renderHook(objectsOf("slow.png"), resolveImage);

		probe.setObjects(objectsOf("other.png"));
		await settleResolutions();
		// The bytes arrive for a src the lookup no longer has a slot for.
		releaseSlowBlob(new Blob(["px"]));
		await settleResolutions();

		const [otherObjectUrl, slowObjectUrl] = createdObjectUrls;
		expect(probe.lookup("slow.png")).toEqual({ status: "loading" });
		expect(revokedObjectUrls).toEqual([slowObjectUrl]);
		expect(probe.lookup("other.png")).toEqual(
			expect.objectContaining({ status: "ready", objectUrl: otherObjectUrl }),
		);
		probe.unmount();
	});

	it("revokes the URL of a resolution that lands after the canvas went away", async () => {
		const reportError = vi.spyOn(console, "error").mockImplementation(() => {});
		const reportWarning = vi
			.spyOn(console, "warn")
			.mockImplementation(() => {});
		let releaseBlob: (blob: Blob) => void = () => {};
		const resolveImage = vi.fn(
			() =>
				new Promise<Blob>((resolve) => {
					releaseBlob = resolve;
				}),
		);
		const probe = renderHook(objectsOf("slow.png"), resolveImage);
		// The resolver is asked one microtask after the effect, so the fetch has
		// to be let out before the canvas goes away for it to be pending at all.
		await act(async () => {});

		probe.unmount();
		releaseBlob(new Blob(["px"]));
		await settleResolutions();

		expect(createdObjectUrls).toHaveLength(1);
		expect(revokedObjectUrls).toEqual(createdObjectUrls);
		expect(reportError).not.toHaveBeenCalled();
		expect(reportWarning).not.toHaveBeenCalled();
	});

	describe("adoptImage", () => {
		it("draws the adopted bytes without asking the host", async () => {
			const resolveImage = vi.fn(async () => new Blob(["px"]));
			const probe = renderHook({}, resolveImage);
			const dropped = new Blob(["dropped"]);

			probe.adoptAndSetObjects("new.png", dropped, objectsOf("new.png"));
			await settleResolutions();

			expect(resolveImage).not.toHaveBeenCalled();
			expect(probe.lookup("new.png")).toEqual({
				status: "ready",
				objectUrl: createdObjectUrls[0],
				blob: dropped,
			});
			expect(revokedObjectUrls).toEqual([]);
			probe.unmount();
		});

		it("keeps the bytes through a change of the document that does not name them yet", async () => {
			const resolveImage = vi.fn(async () => new Blob(["px"]));
			const probe = renderHook({}, resolveImage);
			const dropped = new Blob(["dropped"]);

			probe.adoptAndSetObjects("new.png", dropped, objectsOf("other.png"));
			probe.setObjects(objectsOf("other.png", "new.png"));
			await settleResolutions();

			expect(resolveImage).not.toHaveBeenCalledWith("new.png");
			expect(probe.lookup("new.png")).toMatchObject({ blob: dropped });
			expect(revokedObjectUrls).toEqual([]);

			// Named once, they go with the last object naming them.
			probe.setObjects(objectsOf("other.png"));
			expect(probe.lookup("new.png").status).toBe("loading");
			probe.unmount();
		});

		it("takes the place of an older resolution, revoking its URL", async () => {
			const probe = renderHook(
				objectsOf("same.png"),
				vi.fn(async () => new Blob(["old"])),
			);
			await settleResolutions();
			const replacement = new Blob(["new"]);

			probe.adoptAndSetObjects(
				"same.png",
				replacement,
				objectsOf("same.png", "same.png"),
			);
			await settleResolutions();

			expect(probe.lookup("same.png")).toMatchObject({ blob: replacement });
			expect(revokedObjectUrls).toEqual([createdObjectUrls[0]]);
			probe.unmount();
		});

		it("takes the place of a failed one", async () => {
			const probe = renderHook(
				objectsOf("late.png"),
				vi.fn(() => Promise.reject(new Error("missing"))),
			);
			await settleResolutions();
			expect(probe.lookup("late.png")).toEqual({ status: "error" });

			probe.adoptAndSetObjects(
				"late.png",
				new Blob(["px"]),
				objectsOf("late.png", "late.png"),
			);
			await settleResolutions();

			expect(probe.lookup("late.png").status).toBe("ready");
			probe.unmount();
		});

		it("outlasts a resolution that was still under way", async () => {
			let releaseBlob: (blob: Blob) => void = () => {};
			const probe = renderHook(
				objectsOf("slow.png"),
				vi.fn(
					() =>
						new Promise<Blob>((resolve) => {
							releaseBlob = resolve;
						}),
				),
			);
			await settleResolutions();
			const dropped = new Blob(["dropped"]);

			probe.adoptAndSetObjects(
				"slow.png",
				dropped,
				objectsOf("slow.png", "slow.png"),
			);
			releaseBlob(new Blob(["old"]));
			await settleResolutions();

			expect(probe.lookup("slow.png")).toMatchObject({ blob: dropped });
			expect(revokedObjectUrls).toEqual([createdObjectUrls[1]]);
			probe.unmount();
		});
	});
});
