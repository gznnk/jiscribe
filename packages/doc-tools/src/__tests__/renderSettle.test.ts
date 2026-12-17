// ./render-settle is bundled into two browser pages and read by the CLI's Node
// side, so it may import nothing: a node:* import breaks the pages, a canvas
// import pulls React into the headless CLI.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const RENDER_SETTLE_SOURCE = readFileSync(
	fileURLToPath(new URL("../renderSettle.ts", import.meta.url)),
	"utf8",
);

describe("@jiscribe/doc-tools/render-settle", () => {
	it("imports nothing, so a browser bundle and the Node side can both take it", () => {
		expect(RENDER_SETTLE_SOURCE).not.toMatch(/^\s*import\b/m);
		expect(RENDER_SETTLE_SOURCE).not.toMatch(/\bimport\s*\(/);
		expect(RENDER_SETTLE_SOURCE).not.toMatch(/\brequire\s*\(/);
	});
});
