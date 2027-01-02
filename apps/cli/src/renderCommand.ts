import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

import { validateDoc } from "@jiscribe/doc-tools";

import { parseCommandArgs } from "./parseCommandArgs";
import { readDocText } from "./readDocText";
import { renderDocForFile } from "./render/renderDocForFile";
import { resolveRenderOptions } from "./render/renderOptions";
import { formatDiagnosticLine } from "./reportLines";

const USAGE =
	"usage: jiscribe render <file> -o <out.png|out.svg> [--scale <n>] [--region content|viewbox] [--background <css color>] [--browser <channel|path>]\n";

/**
 * Whether two paths lead to one file, through links included. False when either
 * names nothing yet.
 */
const isSameFile = (leftPath: string, rightPath: string): boolean => {
	const left = statSync(leftPath, { bigint: true, throwIfNoEntry: false });
	const right = statSync(rightPath, { bigint: true, throwIfNoEntry: false });
	return (
		left !== undefined &&
		right !== undefined &&
		left.dev === right.dev &&
		left.ino === right.ino
	);
};

/**
 * Draws a document to a PNG or an SVG, with the document embedded in the image
 * when the output is named `.jis.png` / `.jis.svg`.
 *
 * The document is validated first: a file the canvas would refuse to open is not
 * one to spend a browser launch on, and the diagnostics say more than a blank
 * image would. Drawing over the input itself is refused where the output's name
 * leaves the document out of the image, since the diagram would be lost with it.
 *
 * @param argv - Arguments after the sub-command name; the input file is the single positional — a document, or an image with one embedded, which may be the output itself when it is named `.jis.png` / `.jis.svg` — and the output extension chooses the format
 * @returns The process exit code: 0 on success, 1 when the document is invalid, the output would replace the input with a plain picture or the render fails, 2 for a malformed command line
 */
export const runRenderCommand = async (
	argv: readonly string[],
): Promise<number> => {
	const parsed = parseCommandArgs(USAGE, () =>
		parseArgs({
			args: [...argv],
			options: {
				out: { type: "string", short: "o" },
				scale: { type: "string" },
				region: { type: "string" },
				background: { type: "string" },
				browser: { type: "string" },
			},
			allowPositionals: true,
		}),
	);
	if (parsed === null) {
		return 2;
	}
	const { values, positionals } = parsed;

	const resolved = resolveRenderOptions({
		positionals,
		output: values.out,
		scale: values.scale,
		region: values.region,
		background: values.background,
		browser: values.browser,
	});
	if (!resolved.ok) {
		process.stderr.write(`${resolved.message}\n${USAGE}`);
		return 2;
	}
	const options = resolved.options;

	let text: string;
	try {
		text = readDocText(options.input);
	} catch (error) {
		process.stderr.write(
			`cannot read ${options.input}: ${error instanceof Error ? error.message : String(error)}\n`,
		);
		return 1;
	}

	const validation = validateDoc(text);
	if (!validation.ok || validation.doc === undefined) {
		for (const diagnostic of validation.diagnostics) {
			process.stdout.write(
				`${formatDiagnosticLine(options.input, diagnostic)}\n`,
			);
		}
		process.stderr.write(
			`${options.input} does not validate, so there is nothing to render\n`,
		);
		return 1;
	}

	try {
		if (!options.includeSource && isSameFile(options.input, options.output)) {
			process.stderr.write(
				`${options.output} is the file the document was read from, and an image embeds the document only when it is named .jis.png / .jis.svg: drawing over it would lose the diagram, so nothing was written. Give -o another name, one ending in .jis.${options.format} to keep the document in the image\n`,
			);
			return 1;
		}

		const image = await renderDocForFile(
			validation.doc,
			options.input,
			options,
		);
		mkdirSync(dirname(options.output), { recursive: true });
		writeFileSync(options.output, image.body);
		const size =
			image.pixelSize === null
				? "svg"
				: `${image.pixelSize.width}x${image.pixelSize.height}`;
		process.stdout.write(
			`rendered ${options.input} -> ${options.output} ${size} via ${image.browserDescription}${options.includeSource ? ", document embedded" : ""}\n`,
		);
		return 0;
	} catch (error) {
		process.stderr.write(
			`${error instanceof Error ? error.message : String(error)}\n`,
		);
		return 1;
	}
};
