const NAMED_TAG_NAMES = [
	"button",
	"embed",
	"fieldset",
	"iframe",
	"img",
	"input",
	"object",
	"output",
	"select",
	"textarea",
];

/**
 * Takes away the names by which a `<form>` and a document have the elements in them for
 * properties of their own: in `<form><input name="style"></form>` the form's `style` is the
 * input.
 *
 * @param body - What no such property has been read of yet: a form goes on giving the
 *   element it gave once
 */
export const removeHidingNames = (body: HTMLElement): void => {
	for (const element of [
		...Array.from(body.querySelectorAll(NAMED_TAG_NAMES.join())),
		// Behind what may hide their `removeAttribute`.
		...Array.from(body.querySelectorAll("form")),
	]) {
		element.removeAttribute("name");
		element.removeAttribute("id");
	}
};
