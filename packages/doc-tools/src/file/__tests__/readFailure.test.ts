// What a canvas file or image that cannot be read is reported as.

import { mkdir, realpath } from "node:fs/promises";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadCanvasImageFile } from "../canvasImageStore";
import { loadCanvasFile, readCanvasFileText } from "../canvasStore";
import type { TempCanvasWorkspace } from "./tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "./tempCanvasWorkspace";

let workspace: TempCanvasWorkspace;
let dirPath: string;

beforeAll(async () => {
	workspace = await createTempCanvasWorkspace();
	dirPath = await realpath(workspace.dirPath);
});

afterAll(async () => {
	await workspace.remove();
});

describe("a file that cannot be read", () => {
	it.each([
		["loadCanvasFile", "dir.jis", loadCanvasFile],
		["readCanvasFileText", "dir-text.jis", readCanvasFileText],
		["loadCanvasImageFile", "dir.jis.png", loadCanvasImageFile],
	])(
		"%s names a directory standing where the file should be, which Node's message does not",
		async (_label, fileName, read) => {
			const directoryPath = join(dirPath, fileName);
			await mkdir(directoryPath);

			await expect(read(directoryPath)).rejects.toThrow(
				`failed to read ${directoryPath}: EISDIR: illegal operation on a directory, read`,
			);
		},
	);

	it("names a missing file once, as Node's own message already does", async () => {
		const missingPath = join(dirPath, "missing.jis");

		await expect(loadCanvasFile(missingPath)).rejects.toThrow(
			`failed to read file: ENOENT: no such file or directory, open '${missingPath}'`,
		);
	});
});
