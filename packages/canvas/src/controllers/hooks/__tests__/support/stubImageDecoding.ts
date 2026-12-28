import { vi } from "vitest";

export type ImageDecodingStub = {
	/** Contents of files the decode refuses, as a browser refuses broken bytes; a test adds to it. */
	undecodableTexts: Set<string>;
	/** The MIME types of the Blobs decoded, in order. */
	decodedTypes: string[];
};

/**
 * Stands in for the object URLs and the image decoding jsdom lacks; every image
 * measures 40 by 30. Call it in a `beforeEach`.
 */
export const stubImageDecoding = (): ImageDecodingStub => {
	const undecodableTexts = new Set<string>();
	const decodedTypes: string[] = [];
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
	return { undecodableTexts, decodedTypes };
};
