/**
 * Whether a CSS `font-weight`, as a keyword or a number, draws letters in a bold face.
 * Not isBoldFontWeight, which tells the one weight the bold toggle writes from all others:
 * "600", as many web pages have for bold, is none to that.
 */
export const isFontWeightDrawnBold = (fontWeight: string): boolean =>
	fontWeight === "bold" || fontWeight === "bolder" || Number(fontWeight) >= 600;
