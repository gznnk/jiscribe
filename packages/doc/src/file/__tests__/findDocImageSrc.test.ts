import { describe, expect, it } from "vitest";

import {
	type DocDirectoryEntry,
	type DocImageDirectory,
	findDocImageSrc,
	MAX_SEARCHED_IMAGE_DIRECTORIES,
} from "../findDocImageSrc";

/** A directory tree: a string is a file's contents, null something else, undefined one that cannot be listed. */
type Tree = { [name: string]: Tree | string | null | undefined };

/** Serves a tree, wanting the files whose contents are "wanted", and records what is listed. */
const createDirectory = (tree: Tree) => {
	const listedPaths: string[] = [];
	const readNode = (segments: readonly string[]) =>
		segments.reduce<Tree | string | null | undefined>(
			(node, segment) => (node as Tree)[segment],
			tree,
		);
	const directory: DocImageDirectory = {
		listEntries: async (segments) => {
			listedPaths.push(segments.join("/"));
			const node = readNode(segments);
			if (typeof node !== "object" || node === null) {
				throw new Error("EACCES");
			}
			return Object.entries(node).map(([name, child]): DocDirectoryEntry => {
				if (typeof child === "string") {
					return { name, kind: "file" };
				}
				return { name, kind: child === null ? "other" : "directory" };
			});
		},
		isWantedFile: async (segments) => readNode(segments) === "wanted",
	};
	return { directory, listedPaths };
};

describe("findDocImageSrc", () => {
	it("names a file beside the document by its bare name", async () => {
		const { directory } = createDirectory({ "logo.png": "wanted" });
		expect(await findDocImageSrc("logo.png", directory)).toBe("logo.png");
	});

	it("names a file further down by its path from the document's directory", async () => {
		const { directory } = createDirectory({
			assets: { screens: { "login.png": "wanted" } },
		});
		expect(await findDocImageSrc("login.png", directory)).toBe(
			"assets/screens/login.png",
		);
	});

	it("passes over a file of the same name that is another image", async () => {
		const { directory } = createDirectory({
			"logo.png": "another",
			old: { "logo.png": "wanted" },
		});
		expect(await findDocImageSrc("logo.png", directory)).toBe("old/logo.png");
	});

	it("prefers the copy nearest the document", async () => {
		const { directory } = createDirectory({
			a: { b: { "logo.png": "wanted" } },
			z: { "logo.png": "wanted" },
		});
		expect(await findDocImageSrc("logo.png", directory)).toBe("z/logo.png");
	});

	it("answers null for an image that is not there", async () => {
		const { directory } = createDirectory({ "other.png": "wanted" });
		expect(await findDocImageSrc("logo.png", directory)).toBeNull();
	});

	it("does not enter hidden directories, node_modules or links", async () => {
		const { directory, listedPaths } = createDirectory({
			".git": { "logo.png": "wanted" },
			node_modules: { "logo.png": "wanted" },
			link: null,
			"logo.png": null,
		});
		expect(await findDocImageSrc("logo.png", directory)).toBeNull();
		expect(listedPaths).toEqual([""]);
	});

	it("matches a name composed another way and answers with the disk's spelling", async () => {
		const decomposedName = "ガ.png".normalize("NFD");
		const { directory } = createDirectory({ [decomposedName]: "wanted" });
		expect(await findDocImageSrc("ガ.png".normalize("NFC"), directory)).toBe(
			decomposedName,
		);
	});

	it("answers null for a file no image object may name, listing nothing", async () => {
		const { directory, listedPaths } = createDirectory({ "a.txt": "wanted" });
		expect(await findDocImageSrc("a.txt", directory)).toBeNull();
		expect(listedPaths).toEqual([]);
	});

	it("passes over a file whose path cannot stand in a src", async () => {
		const { directory } = createDirectory({ "a\\b.png": "wanted" });
		expect(await findDocImageSrc("a\\b.png", directory)).toBeNull();
	});

	it("passes over a directory below that cannot be listed", async () => {
		const { directory } = createDirectory({
			closed: undefined,
			open: { "logo.png": "wanted" },
		});
		expect(await findDocImageSrc("logo.png", directory)).toBe("open/logo.png");
	});

	it("rejects when the document's own directory cannot be listed", async () => {
		await expect(
			findDocImageSrc("logo.png", {
				listEntries: async () => {
					throw new Error("EACCES");
				},
				isWantedFile: async () => true,
			}),
		).rejects.toThrow("EACCES");
	});

	it("gives up once it has listed its limit of directories", async () => {
		const tree: Tree = {};
		for (let index = 0; index < MAX_SEARCHED_IMAGE_DIRECTORIES + 10; index++) {
			tree[`d${index}`] = {};
		}
		tree[`d${MAX_SEARCHED_IMAGE_DIRECTORIES + 5}`] = { "logo.png": "wanted" };
		const { directory, listedPaths } = createDirectory(tree);
		expect(await findDocImageSrc("logo.png", directory)).toBeNull();
		expect(listedPaths).toHaveLength(MAX_SEARCHED_IMAGE_DIRECTORIES);
	});
});
