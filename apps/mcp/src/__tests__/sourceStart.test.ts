import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it } from "vitest";

const START_TIMEOUT_MS = 60_000;

const tsxCliPath = createRequire(import.meta.url).resolve("tsx/cli");
const entryPath = fileURLToPath(new URL("../index.ts", import.meta.url));

// The other tests and the bundled build resolve modules through Vite and esbuild,
// where a package entry made of `export *` works; under tsx it can hide its names
// (see the entry of @jiscribe/geometry) and end the server on import.
describe("the server run from source", () => {
	it(
		"starts under tsx and lists its tools",
		async () => {
			const client = new Client({
				name: "source-start-test",
				version: "0.0.0",
			});
			try {
				await client.connect(
					new StdioClientTransport({
						command: process.execPath,
						args: [tsxCliPath, entryPath],
					}),
				);
				const { tools } = await client.listTools();
				expect(tools.map(({ name }) => name)).toContain("open_canvas");
			} finally {
				await client.close();
			}
		},
		START_TIMEOUT_MS,
	);
});
