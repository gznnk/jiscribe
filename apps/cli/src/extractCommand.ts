import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { validateDoc } from "@jiscribe/doc-tools";
import {
	CanvasFileError,
	saveCanvasFile,
	toCanvasFilePath,
} from "@jiscribe/doc-tools/file";

import { parseCommandArgs } from "./parseCommandArgs";
import { isDocImagePath, readDocText } from "./readDocText";
import { formatDiagnosticLine } from "./reportLines";
import { VALIDATOR_NAME } from "./validatorName";

const USAGE =
	"usage: jiscribe extract <image.png|image.svg> -o <out.jis.json>\n";

/**
 * Writes the document embedded in an image out as a canvas file: the way to
 * edit one where no browser can redraw the image for `op`; `render` turns the
 * edited file back into the image.
 *
 * The document the image carries is validated like any other input and written the way
 * every canvas file is saved (`saveCanvasFile`), so what lands on disk is what
 * the parser read: a property it does not know is left out, and reported as a
 * warning.
 *
 * @param argv - Arguments after the sub-command name; the image is the single positional (`.png` or `.svg`), and `-o` names the canvas file to write, replacing one already there
 * @returns The process exit code: 0 on success, 1 when the image cannot be read, carries no document or carries one that does not validate, or the file cannot be written, 2 for a malformed command line
 */
export const runExtractCommand = async (
	argv: readonly string[],
): Promise<number> => {
	const parsed = parseCommandArgs(USAGE, () =>
		parseArgs({
			args: [...argv],
			options: { out: { type: "string", short: "o" } },
			allowPositionals: true,
		}),
	);
	if (parsed === null) {
		return 2;
	}
	const { values, positionals } = parsed;

	if (positionals.length !== 1) {
		process.stderr.write(
			`${positionals.length === 0 ? "extract needs one image" : "extract takes one image at a time"}\n${USAGE}`,
		);
		return 2;
	}
	const input = positionals[0];
	if (!isDocImagePath(input)) {
		process.stderr.write(
			`extract reads a .png or .svg with a document embedded, but got: ${input}\n${USAGE}`,
		);
		return 2;
	}
	if (values.out === undefined) {
		process.stderr.write(`-o / --out is required\n${USAGE}`);
		return 2;
	}

	let outputPath: string;
	try {
		outputPath = await toCanvasFilePath(resolve(values.out));
	} catch (error) {
		if (!(error instanceof CanvasFileError)) {
			throw error;
		}
		process.stderr.write(`${error.message}\n${USAGE}`);
		return 2;
	}

	let text: string;
	try {
		text = readDocText(input);
	} catch (error) {
		process.stderr.write(
			`cannot read ${input}: ${error instanceof Error ? error.message : String(error)}\n`,
		);
		return 1;
	}

	const validation = validateDoc(text);
	for (const diagnostic of validation.diagnostics) {
		process.stdout.write(`${formatDiagnosticLine(input, diagnostic)}\n`);
	}
	if (!validation.ok || validation.doc === undefined) {
		process.stderr.write(
			`the document embedded in ${input} does not validate, so nothing was written\n`,
		);
		return 1;
	}

	try {
		await saveCanvasFile(outputPath, validation.doc, {
			validatorName: VALIDATOR_NAME,
			// The image carries these values already; copying them out adds none.
			skipsGeometryMaxCheck: true,
		});
	} catch (error) {
		if (!(error instanceof CanvasFileError)) {
			throw error;
		}
		process.stderr.write(`cannot write ${values.out}: ${error.message}\n`);
		return 1;
	}
	process.stdout.write(`extracted ${input} -> ${values.out}\n`);
	return 0;
};
