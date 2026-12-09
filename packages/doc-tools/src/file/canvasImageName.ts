/**
 * The names an image with its diagram embedded takes — the ones the VSCode
 * extension opens as a diagram.
 */
const CANVAS_IMAGE_NAME_PATTERN = /\.jis\.(?:png|svg)$/i;

/**
 * Whether a path is named as an image that carries its diagram: `.jis.png` or
 * `.jis.svg`.
 *
 * The name is the whole test. A host decides by it what an image is before
 * anything is read: one named so is written with the document embedded, or is
 * not to be written over with a plain picture.
 *
 * @param path - Path or bare file name; only how the string ends is read (case ignored), so the file is never opened and need not exist, and a directory named `.jis.png` does not make the files inside it match
 */
export const isCanvasImageName = (path: string): boolean =>
	CANVAS_IMAGE_NAME_PATTERN.test(path);
