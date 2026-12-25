/** Whether a CSS `font-weight`, as a keyword or a number, draws letters bold. */
export const isBoldFontWeight = (fontWeight: string): boolean =>
	fontWeight === "bold" || fontWeight === "bolder" || Number(fontWeight) >= 600;
