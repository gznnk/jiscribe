/**
 * Whether a character is horizontal whitespace inside a line: what a wrap may
 * break behind, and what hangs past the edge of a line cut there. A newline is
 * not one — it ends the line rather than sitting in it.
 *
 * @param char - One character, as a code point or a UTF-16 code unit; anything longer is never a space
 */
export const isSpaceCharacter = (char: string): boolean =>
	char === " " || char === "\t";
