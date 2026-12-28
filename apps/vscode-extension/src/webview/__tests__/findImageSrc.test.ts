import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import type { WebviewToExtensionMessage } from "../../types/messages";
import { createWebviewImageSrcFinder } from "../findImageSrc";

type FindImageSrcRequest = Extract<
	WebviewToExtensionMessage,
	{ type: "findImageSrc" }
>;

/** Finder wired to a recorder of the findImageSrc messages it posts. */
const makeFinder = (isEditingPaused = () => false) => {
	const posted: FindImageSrcRequest[] = [];
	let announcePost = () => {};
	/** Settles once the next request is posted, which hashing the file puts off. */
	const nextPost = () =>
		new Promise<void>((resolve) => {
			announcePost = resolve;
		});
	const finder = createWebviewImageSrcFinder((message) => {
		if (message.type === "findImageSrc") {
			posted.push(message);
			announcePost();
		}
	}, isEditingPaused);
	return { finder, posted, nextPost };
};

const droppedImage = new File(["px"], "a.png", { type: "image/png" });

describe("createWebviewImageSrcFinder", () => {
	it("posts the file's fingerprint and resolves to the src that comes back", async () => {
		const { finder, posted, nextPost } = makeFinder();

		const requestPosted = nextPost();
		const pending = finder.findImageSrc(droppedImage);
		await requestPosted;
		expect(posted[0].image).toEqual({
			fileName: "a.png",
			byteLength: 2,
			sha256: createHash("sha256").update("px").digest("hex"),
		});
		finder.handleImageSrcFound({
			type: "imageSrcFound",
			requestId: posted[0].requestId,
			ok: true,
			src: "images/a.png",
		});

		expect(await pending).toBe("images/a.png");
	});

	it("rejects with the Extension's reason", async () => {
		const { finder, posted, nextPost } = makeFinder();

		const requestPosted = nextPost();
		const pending = finder.findImageSrc(droppedImage);
		await requestPosted;
		finder.handleImageSrcFound({
			type: "imageSrcFound",
			requestId: posted[0].requestId,
			ok: false,
			error: "no folder",
		});

		await expect(pending).rejects.toThrow("no folder");
	});

	it("rejects an answer arriving while editing is paused", async () => {
		let isPaused = false;
		const { finder, posted, nextPost } = makeFinder(() => isPaused);

		const requestPosted = nextPost();
		const pending = finder.findImageSrc(droppedImage);
		await requestPosted;
		isPaused = true;
		finder.handleImageSrcFound({
			type: "imageSrcFound",
			requestId: posted[0].requestId,
			ok: true,
			src: "a.png",
		});

		await expect(pending).rejects.toThrow("paused");
	});
});
