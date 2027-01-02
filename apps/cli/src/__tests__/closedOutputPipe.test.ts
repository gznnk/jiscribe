import { spawn } from "node:child_process";
import {
	copyFileSync,
	existsSync,
	mkdtempSync,
	openSync,
	closeSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** What `pnpm build:cli` writes. These tests run it, so rebuild after editing src/. */
const CLI_BUNDLE = fileURLToPath(
	new URL("../../dist/index.mjs", import.meta.url),
);

const docToolsFixture = (name: string): string =>
	fileURLToPath(
		new URL(
			`../../../../packages/doc-tools/src/__tests__/fixtures/${name}`,
			import.meta.url,
		),
	);

/** A device whose every write fails with ENOSPC. Linux has it, macOS and Windows do not. */
const FULL_DEVICE = "/dev/full";

type OutputName = "stdout" | "stderr";

/**
 * Run the built CLI with the read end of the named outputs closed before it
 * writes: they are closed as soon as the process is spawned, long before Node has
 * started up in it.
 */
const runWithClosedOutputs = (
	args: readonly string[],
	closedOutputs: readonly OutputName[],
): Promise<{ code: number | null; stdout: string; stderr: string }> =>
	new Promise((resolve, reject) => {
		const cli = spawn(process.execPath, [CLI_BUNDLE, ...args], {
			stdio: ["ignore", "pipe", "pipe"],
		});
		const received = { stdout: "", stderr: "" };
		for (const name of ["stdout", "stderr"] as const) {
			if (closedOutputs.includes(name)) {
				cli[name].destroy();
			} else {
				cli[name].on("data", (chunk) => {
					received[name] += String(chunk);
				});
			}
		}
		cli.on("error", reject);
		cli.on("close", (code) => resolve({ code, ...received }));
	});

// Skipped on a checkout with no build; CI builds the CLI before the unit tests.
describe.skipIf(!existsSync(CLI_BUNDLE))("a closed output pipe", () => {
	let workDir: string;
	beforeAll(() => {
		workDir = mkdtempSync(join(tmpdir(), "jiscribe-closed-pipe-"));
	});
	afterAll(() => {
		rmSync(workDir, { recursive: true, force: true });
	});

	it.each([
		{ args: ["--help"], exitCode: 0 },
		{
			args: ["measure", "--width", "100", "--font-size", "16", "hello"],
			exitCode: 0,
		},
		// Writes once per finding, so writes go on after the first one has failed.
		{
			args: [
				"diagnose",
				docToolsFixture("broken.jis.json"),
				docToolsFixture("overflowing.jis.json"),
			],
			exitCode: 1,
		},
	])(
		"leaves the exit code of $args.0 at $exitCode and stderr empty",
		async ({ args, exitCode }) => {
			const openRun = await runWithClosedOutputs(args, []);
			expect(openRun.code).toBe(exitCode);
			expect(openRun.stdout).not.toBe("");

			expect(await runWithClosedOutputs(args, ["stdout"])).toEqual({
				code: exitCode,
				stdout: "",
				stderr: "",
			});
		},
	);

	it("reports an edit that was saved as a success", async () => {
		const file = join(workDir, "edited.jis.json");
		copyFileSync(docToolsFixture("fitting.jis.json"), file);
		const textBeforeEdit = readFileSync(file, "utf8");

		const { code, stderr } = await runWithClosedOutputs(
			[
				"op",
				file,
				"add_objects",
				"--args",
				JSON.stringify({
					objects: [{ type: "rect", x: 0, y: 0, width: 100, height: 50 }],
				}),
			],
			["stdout"],
		);

		expect(readFileSync(file, "utf8")).not.toBe(textBeforeEdit);
		expect({ code, stderr }).toEqual({ code: 0, stderr: "" });
	});

	it("keeps the usage exit code when stderr is closed too, as with 2>&1", async () => {
		const { code } = await runWithClosedOutputs(
			["no-such-command"],
			["stdout", "stderr"],
		);
		expect(code).toBe(2);
	});

	it.skipIf(!existsSync(FULL_DEVICE))(
		"still fails on a write error that is not a closed pipe",
		async () => {
			const fullDevice = openSync(FULL_DEVICE, "w");
			try {
				const cli = spawn(process.execPath, [CLI_BUNDLE, "--help"], {
					stdio: ["ignore", fullDevice, "pipe"],
				});
				let stderr = "";
				cli.stderr!.on("data", (chunk) => {
					stderr += String(chunk);
				});
				const code = await new Promise((resolve, reject) => {
					cli.on("error", reject);
					cli.on("close", resolve);
				});
				expect(code).toBe(1);
				expect(stderr).toContain("ENOSPC");
			} finally {
				closeSync(fullDevice);
			}
		},
	);
});
