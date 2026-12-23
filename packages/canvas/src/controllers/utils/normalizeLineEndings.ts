/** Line endings as `\n` alone, the way a copy writes them and the way a clipboard may not hand them back. */
export const normalizeLineEndings = (text: string): string =>
	text.replace(/\r\n?/g, "\n");
