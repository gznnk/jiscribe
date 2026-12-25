/** The properties readPastedBlocks and readForeignStyle look at. */
const READ_PROPERTY_NAMES = [
	"display",
	"font-family",
	"font-style",
	"font-weight",
	"text-decoration",
	"text-decoration-line",
	"white-space",
	"white-space-collapse",
];

/**
 * What a selector is not looked for with: attributes, siblings and pseudo-classes, of
 * which one alone (`:has`) may take a time quadratic in the elements; and an escape, which
 * can hide how long a part of the selector is.
 */
const COSTLY_SELECTOR = /[:[+~\\]/;

/**
 * The longest part of a selector (`p.a` in `p.a, li`) that is looked for, in characters. A
 * browser runs out of stack over some ten thousand classes in one, and the tab is gone.
 */
const MAX_SELECTOR_PART_LENGTH = 200;

/** The characters of a selector's part that count as one check: its classes are each looked at. */
const CHECKED_PART_LENGTH = 20;

/** The most style rules that are looked at. */
const MAX_RULE_COUNT = 10_000;

/** The most times an element is held against one part of a selector (`p.a, li.a` has two). */
const MAX_SELECTOR_CHECK_COUNT = 40_000_000;

/** The most characters of declarations given to elements, counted anew for each element. */
const MAX_DECLARED_LENGTH = 10_000_000;

type ReadDeclarations = [propertyName: string, value: string][];

const readDeclarations = (style: CSSStyleDeclaration): ReadDeclarations =>
	READ_PROPERTY_NAMES.flatMap((name): ReadDeclarations => {
		const value = style.getPropertyValue(name);
		return value === "" ? [] : [[name, value]];
	});

/**
 * Finds what the rules declare for each element, a later rule over an earlier one,
 * whichever is the more specific.
 *
 * @returns null where that is more work than a paste may wait for
 */
const matchRules = (
	body: HTMLElement,
	rules: readonly CSSStyleRule[],
): Map<HTMLElement, Map<string, string>> | null => {
	if (rules.length > MAX_RULE_COUNT) {
		return null;
	}
	const elementCount = body.getElementsByTagName("*").length;
	const declarationsByElement = new Map<HTMLElement, Map<string, string>>();
	let selectorCheckCount = 0;
	let declaredLength = 0;
	for (const { selectorText, style } of rules) {
		const declarations = readDeclarations(style);
		if (declarations.length === 0 || COSTLY_SELECTOR.test(selectorText)) {
			continue;
		}
		const partLengths = selectorText
			.split(/[\s,>]+/)
			.map(({ length }) => length);
		if (partLengths.some((length) => length > MAX_SELECTOR_PART_LENGTH)) {
			continue;
		}
		for (const length of partLengths) {
			selectorCheckCount +=
				Math.ceil(length / CHECKED_PART_LENGTH) * elementCount;
		}
		if (selectorCheckCount > MAX_SELECTOR_CHECK_COUNT) {
			return null;
		}
		const elements = body.querySelectorAll<HTMLElement>(selectorText);
		declaredLength += declarations.flat().join("").length * elements.length;
		if (declaredLength > MAX_DECLARED_LENGTH) {
			return null;
		}
		elements.forEach((element) => {
			let declared = declarationsByElement.get(element);
			if (declared === undefined) {
				declared = new Map();
				declarationsByElement.set(element, declared);
			}
			for (const [name, value] of declarations) {
				declared.set(name, value);
			}
		});
	}
	return declarationsByElement;
};

/**
 * Writes what the `<style>` elements in pasted HTML say on the elements it is about, where
 * their own `style` does not say it, and takes the `<style>` elements out. ProseMirror would
 * do it otherwise, by every rule there is and in a time an author of the HTML can choose.
 *
 * Style sheets that take more work than the limits above are left out whole: all text and
 * what the elements say by themselves stay, and only formats told by a style sheet alone
 * are lost. So are, in any style sheet, those of rules in a group (`@media`), which
 * ProseMirror passes over as well, and of a selector that is COSTLY_SELECTOR or has a part
 * longer than MAX_SELECTOR_PART_LENGTH.
 */
export const applyStyleSheets = (body: HTMLElement): void => {
	const styleElements = Array.from(body.querySelectorAll("style"));
	const rules = styleElements
		.flatMap(({ sheet }) => Array.from(sheet?.cssRules ?? []))
		.filter((rule) => rule instanceof CSSStyleRule);
	const declarationsByElement = matchRules(body, rules);
	styleElements.forEach((element) => {
		element.remove();
	});
	declarationsByElement?.forEach((declared, { style }) => {
		declared.forEach((value, name) => {
			if (style.getPropertyValue(name) === "") {
				style.setProperty(name, value);
			}
		});
	});
};
