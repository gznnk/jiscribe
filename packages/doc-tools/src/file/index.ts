// Reading and writing canvas files from Node: the path gate, a validated load, a
// write-back that refuses to leave the file worse than it found it, the atomic
// replacement under it, the check that the images a document names are on disk
// beside it, and the name an image carrying its diagram goes by. The package
// root has no file reading or writing; this entry is where it lives.
//
// e.g. `import { loadCanvasFile, saveCanvasFile } from "@jiscribe/doc-tools/file";`
export {
	CANVAS_FILE_EXTENSIONS,
	CanvasFileError,
	createEmptyCanvasDoc,
	ensureCanvasFile,
	formatParseResult,
	hasCanvasFileExtension,
	IntroducedDiagnosticsError,
	loadCanvasFile,
	readCanvasFileText,
	saveCanvasFile,
	serializeCanvasFile,
	toCanvasFilePath,
} from "./canvasStore";
export type { LoadedCanvasFile, SaveCanvasFileOptions } from "./canvasStore";

export {
	isSameFileIdentity,
	prepareAtomicWrite,
	readFileSnapshot,
	writeFileAtomically,
} from "./atomicWrite";
export type {
	FileIdentity,
	FileSnapshot,
	PreparedAtomicWrite,
} from "./atomicWrite";

export { realpathDeepestExisting } from "./realpathDeepestExisting";

export { isInsideRoot } from "./isInsideRoot";

export { CANVAS_IMAGE_EXTENSIONS, isCanvasImageName } from "./canvasImageName";

// The same gate, load and write-back for an image that carries its diagram
// (.jis.png / .jis.svg), where a write-back draws the image again
export {
	embedCanvasImageSource,
	embedCanvasImageSourceText,
	loadCanvasImageFile,
	imageFormatOfPath,
	readCanvasImageDocText,
	readCanvasImageFileText,
	readCanvasImageSource,
	saveCanvasImageFile,
	toCanvasImagePath,
	writeCanvasImageFile,
} from "./canvasImageStore";
export type {
	CanvasImageFormat,
	SaveCanvasImageFileOptions,
} from "./canvasImageStore";

// What a drawn image is framed with and laid on, so every host that draws a
// document to an image draws the same picture of it
export {
	RENDER_CONTENT_MARGIN,
	RENDER_DEFAULT_SCALE,
	resolveRenderBackground,
	resolveRenderContentMargin,
} from "./imageRenderDefaults";

export { diagnoseImageSources } from "./diagnoseImageSources";
export { collectImageSources } from "./collectImageSources";

export { isErrnoWithCode } from "./nodeErrors";

// The parser every function here (and validateDoc) reads with, for a host that
// judges a file's text the same way without loading it
export { getStandardCanvasParser } from "../standardCanvasParser";
