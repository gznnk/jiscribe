import { fileURLToPath } from "node:url";

import type * as docToolsModule from "@jiscribe/doc-tools";
import type * as docToolsFileModule from "@jiscribe/doc-tools/file";
import { afterEach, expect, it, vi } from "vitest";

import { runCheckCommand } from "../checkCommand";

const mocked = vi.hoisted(() => ({
	docFindings: [] as docToolsModule.Diagnostic[],
	imageFindings: [] as docToolsModule.Diagnostic[],
}));

vi.mock("@jiscribe/doc-tools", async (importActual) => ({
	...(await importActual<typeof docToolsModule>()),
	diagnoseDoc: () => mocked.docFindings,
}));

vi.mock("@jiscribe/doc-tools/file", async (importActual) => ({
	...(await importActual<typeof docToolsFileModule>()),
	diagnoseImageSources: async () => mocked.imageFindings,
}));

/** More than one call can take as arguments, so a spread of as many throws. */
const FINDING_COUNT = 200_000;

const fittingPath = fileURLToPath(
	new URL(
		"../../../../packages/doc-tools/src/__tests__/fixtures/fitting.jis.json",
		import.meta.url,
	),
);

afterEach(() => {
	vi.restoreAllMocks();
	mocked.docFindings = [];
	mocked.imageFindings = [];
});

it.each(["docFindings", "imageFindings"] as const)(
	"diagnose prints every one of more %s than a call can take as arguments",
	async (source) => {
		mocked[source] = Array.from({ length: FINDING_COUNT }, () => ({
			severity: "warning",
			message: "made up",
		}));
		let lineCount = 0;
		vi.spyOn(process.stdout, "write").mockImplementation(() => {
			lineCount += 1;
			return true;
		});

		expect(await runCheckCommand([fittingPath], true)).toBe(0);

		// Every finding, then the file's own ok line.
		expect(lineCount).toBe(FINDING_COUNT + 1);
	},
);
