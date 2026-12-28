import { describe, expect, it } from "vitest";

import { MAX_SEARCHED_IMAGE_DIRECTORIES } from "../docImageDirectory";
import { listDocImageSrcs } from "../listDocImageSrcs";
import {
	createImageDirectory,
	type ImageDirectoryTree,
} from "./support/createImageDirectory";

/** A tree of `count` empty directories side by side, the document's own not counted. */
const createWideTree = (count: number): ImageDirectoryTree =>
	Object.fromEntries(
		Array.from({ length: count }, (_, index) => [`d${index}`, {}]),
	);

describe("listDocImageSrcs", () => {
	it("lists the nearest first, then by directory and by name, by code unit", async () => {
		const { directory } = createImageDirectory({
			b: { "a.png": "", deeper: { "a.png": "" } },
			a: { "z.png": "", "é.png": "", "B.png": "" },
			"z.png": "",
			"a.png": "",
			"Z.svg": "",
		});

		expect(await listDocImageSrcs(directory)).toEqual({
			srcs: [
				"Z.svg",
				"a.png",
				"z.png",
				"a/B.png",
				"a/z.png",
				"a/é.png",
				"b/a.png",
				"b/deeper/a.png",
			],
			isTruncated: false,
		});
	});

	it("leaves out what no image object may name", async () => {
		const { directory } = createImageDirectory({
			"notes.txt": "",
			"diagram.jis": "",
			"a\\b.png": "",
			"link.png": null,
			"folder.png": {},
			"UPPER.PNG": "",
		});

		expect((await listDocImageSrcs(directory)).srcs).toEqual(["UPPER.PNG"]);
	});

	it("does not enter hidden directories or node_modules, and passes over one that cannot be listed", async () => {
		const { directory } = createImageDirectory({
			".git": { "a.png": "" },
			node_modules: { "a.png": "" },
			closed: undefined,
			open: { "a.png": "" },
		});

		expect(await listDocImageSrcs(directory)).toEqual({
			srcs: ["open/a.png"],
			isTruncated: false,
		});
	});

	it("rejects when the document's own directory cannot be listed", async () => {
		await expect(
			listDocImageSrcs({
				listEntries: async () => {
					throw new Error("EACCES");
				},
			}),
		).rejects.toThrow("EACCES");
	});

	it.each([
		["exactly its limit of directories", 0, false],
		["one directory more than its limit", 1, true],
	])("says whether it was cut short, on %s", async (_name, excess, isCut) => {
		// The document's own directory counts as one
		const { directory, listedPaths } = createImageDirectory({
			...createWideTree(MAX_SEARCHED_IMAGE_DIRECTORIES - 1 + excess),
			"a.png": "",
		});

		expect(await listDocImageSrcs(directory)).toEqual({
			srcs: ["a.png"],
			isTruncated: isCut,
		});
		expect(listedPaths).toHaveLength(MAX_SEARCHED_IMAGE_DIRECTORIES);
	});
});
