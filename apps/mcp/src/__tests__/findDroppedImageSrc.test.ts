// The viewer's side of asking what a dropped image is to be named by: what it
// sends, and which answers it takes for one. `fetch` is replaced here; the host's
// side is in viewerHttpServer.test.ts.

import { createHash } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { SESSION_TOKEN_HEADER } from "../shared/fileApiRoute";
import { IMAGE_SRC_API_PATHNAME } from "../shared/imageSrcRoute";
import { createDroppedImageSrcFinder } from "../viewer/findDroppedImageSrc";

const stubFetch = (response: Response) => {
	const fetchStub = vi.fn((_url: string, _init: RequestInit) =>
		Promise.resolve(response),
	);
	vi.stubGlobal("fetch", fetchStub);
	return fetchStub;
};

const droppedImage = new File(["px"], "a.png", { type: "image/png" });
const findImageSrc = createDroppedImageSrcFinder("docs/d.jis", "token-1");

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("createDroppedImageSrcFinder", () => {
	it("sends the document and the file's fingerprint under the session's token", async () => {
		const fetchStub = stubFetch(Response.json({ src: "images/a.png" }));

		expect(await findImageSrc(droppedImage)).toBe("images/a.png");

		const [url, init] = fetchStub.mock.calls[0];
		expect(url).toBe(IMAGE_SRC_API_PATHNAME);
		expect(init.method).toBe("POST");
		expect(init.headers).toMatchObject({ [SESSION_TOKEN_HEADER]: "token-1" });
		expect(JSON.parse(init.body as string)).toEqual({
			docPath: "docs/d.jis",
			fileName: "a.png",
			byteLength: 2,
			sha256: createHash("sha256").update("px").digest("hex"),
		});
	});

	it("hands on that the file was not found", async () => {
		stubFetch(Response.json({ src: null }));

		expect(await findImageSrc(droppedImage)).toBeNull();
	});

	it("rejects on a refusal, and on an answer without a src", async () => {
		stubFetch(Response.json({ error: "no" }, { status: 401 }));
		await expect(findImageSrc(droppedImage)).rejects.toThrow("401");

		stubFetch(Response.json({}));
		await expect(findImageSrc(droppedImage)).rejects.toThrow("without a src");
	});
});
