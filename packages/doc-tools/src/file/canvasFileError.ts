/**
 * An error thrown by the canvas file functions here (path checks, file I/O and
 * validation), carrying a message fit to show as it is to whoever named the file.
 */
export class CanvasFileError extends Error {}

/**
 * The {@link CanvasFileError} a write-back (saveCanvasFile, saveCanvasImageFile) throws when the document
 * would carry a finding the file it was loaded from did not, or a shape past
 * `GEOMETRY_MAGNITUDE_MAX` that was not past it there, for a caller that
 * answers that refusal apart from a failed or overtaken write.
 */
export class IntroducedDiagnosticsError extends CanvasFileError {}
