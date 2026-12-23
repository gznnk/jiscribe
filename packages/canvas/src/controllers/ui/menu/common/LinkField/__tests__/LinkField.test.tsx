// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessages";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import type { CanvasSelection } from "../../../../../selection/CanvasSelection";
import type { SelectionValue } from "../../../../../style/SelectionValue";
import type { SelectionStyleReader } from "../../../SelectionStyleReaderContext";
import { SelectionStyleReaderContext } from "../../../SelectionStyleReaderContext";
import { LinkField } from "../LinkField";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const URL = "https://example.com/";
const OTHER_URL = "https://example.org/";

type LinkValue = SelectionValue<string | undefined>;

const linkOf = (value: string | undefined): LinkValue => ({
	kind: "single",
	value,
});
const PARTLY_LINKED: LinkValue = { kind: "mixed", values: [URL, undefined] };
const TWO_LINKS: LinkValue = { kind: "mixed", values: [URL, OTHER_URL] };

type FieldProps = {
	link: LinkValue;
	selection?: CanvasSelection;
	isFocusRequested?: boolean;
	onFocused?: () => void;
	onStyleIntent?: (intent: unknown, commit: boolean) => void;
	onClose?: () => void;
};

/** The field over a selection whose link is what the field itself last wrote, as the canvas has it. */
const Field: React.FC<FieldProps> = ({
	link: initialLink,
	selection = selectionOf(["a"]),
	isFocusRequested = false,
	onFocused = () => {},
	onStyleIntent,
	onClose,
}) => {
	const [link, setLink] = useState(initialLink);
	return (
		<SelectionStyleReaderContext.Provider
			value={(() => link) as unknown as SelectionStyleReader}
		>
			<LinkField
				selection={selection}
				isFocusRequested={isFocusRequested}
				onFocused={onFocused}
				onStyleIntent={(intent, commit) => {
					onStyleIntent?.(intent, commit);
					if (intent.kind === "link") {
						setLink(linkOf((intent as { url?: string }).url));
					}
				}}
				onClose={onClose}
			/>
		</SelectionStyleReaderContext.Provider>
	);
};

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const inputOf = (): HTMLInputElement => {
	const input = container?.querySelector("input");
	if (!input) {
		throw new Error("the field did not render an input");
	}
	return input;
};

const render = (element: React.ReactElement): void => {
	if (!container) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted?.render(element);
	});
};

/** The field with the focus in it, as a press on it leaves it. */
const renderFocused = (props: FieldProps): void => {
	render(<Field {...props} />);
	act(() => {
		inputOf().focus();
	});
};

/** What React's own change handler needs: the value set through the native setter it tracks. */
const type = (text: string): void => {
	const input = inputOf();
	const setValue = Object.getOwnPropertyDescriptor(
		HTMLInputElement.prototype,
		"value",
	)?.set;
	act(() => {
		setValue?.call(input, text);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
};

/** Presses a key in the input, or on the button given, and hands back the event to see what was done with it. */
const press = (
	key: string,
	{
		target = inputOf(),
		...eventInit
	}: KeyboardEventInit & { target?: Element } = {},
): KeyboardEvent => {
	const event = new KeyboardEvent("keydown", {
		key,
		bubbles: true,
		cancelable: true,
		...eventInit,
	});
	act(() => {
		target.dispatchEvent(event);
	});
	return event;
};

/** The keys that reach the canvas root around the field, which listens natively (useKeyboardShortcuts). */
const recordCanvasKeys = (): string[] => {
	const keys: string[] = [];
	container?.addEventListener("keydown", ({ key, ctrlKey, metaKey }) => {
		keys.push(`${ctrlKey ? "Ctrl+" : ""}${metaKey ? "Cmd+" : ""}${key}`);
	});
	return keys;
};

const blur = (): void => {
	act(() => {
		inputOf().blur();
	});
};

/** A press elsewhere on the page that moves no focus, as one on the canvas. jsdom has no PointerEvent. */
const pressOutside = (): void => {
	act(() => {
		document.body.dispatchEvent(
			new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
		);
	});
};

const openAnchor = (): HTMLAnchorElement | null =>
	container?.querySelector("a") ?? null;
const removeButton = (): HTMLButtonElement | null =>
	container?.querySelector("button") ?? null;

/** Presses a button the way a pointer does; a press whose default is prevented moves no focus. */
const click = (target: Element): void => {
	act(() => {
		for (const eventType of ["pointerdown", "mousedown"]) {
			const isDefaultLeft = target.dispatchEvent(
				new MouseEvent(eventType, { bubbles: true, cancelable: true }),
			);
			if (isDefaultLeft) {
				inputOf().blur();
			}
		}
		target.dispatchEvent(
			new MouseEvent("click", { bubbles: true, cancelable: true }),
		);
	});
};

const refusal = defaultCanvasMessages.menuLinkRefused;

afterEach(() => {
	act(() => {
		root?.unmount();
	});
	container?.remove();
	container = null;
	root = null;
});

describe("LinkField", () => {
	describe("committing what is typed", () => {
		it("writes nothing while typing, and once on Enter, the URL completed", () => {
			const onStyleIntent = vi.fn();
			renderFocused({ link: linkOf(undefined), onStyleIntent });

			type("exam");
			type("example.com");
			expect(onStyleIntent).not.toHaveBeenCalled();

			press("Enter");
			expect(onStyleIntent.mock.calls).toEqual([
				[{ kind: "link", url: "https://example.com" }, true],
			]);
			expect(inputOf().value).toBe("https://example.com");
			expect(document.activeElement).not.toBe(inputOf());
		});

		it.each([
			["a blur", blur],
			["a press outside", pressOutside],
		])("writes once on %s, a second leave adding nothing", (_case, leave) => {
			const onStyleIntent = vi.fn();
			renderFocused({ link: linkOf(URL), onStyleIntent });
			type("example.org");
			leave();
			pressOutside();
			blur();
			expect(onStyleIntent.mock.calls).toEqual([
				[{ kind: "link", url: "https://example.org" }, true],
			]);
		});

		it.each<[string, LinkValue, string]>([
			["nothing typed over a link", linkOf(URL), URL],
			["the same URL typed with whitespace around it", linkOf(URL), ` ${URL} `],
			["the same URL typed without its scheme", linkOf(URL), "example.com/"],
			["the field of text with no link left empty", linkOf(undefined), ""],
			["whitespace typed where the links disagree", TWO_LINKS, "  "],
		])("writes nothing for %s", (_case, link, typed) => {
			const onStyleIntent = vi.fn();
			renderFocused({ link, onStyleIntent });
			const shown = inputOf().value;
			type("x");
			type(typed);
			press("Enter");
			expect(onStyleIntent).not.toHaveBeenCalled();
			expect(inputOf().value).toBe(shown);
			expect(container?.textContent).not.toContain(refusal);
		});

		it("takes the link off when emptied", () => {
			const onStyleIntent = vi.fn();
			renderFocused({ link: linkOf(URL), onStyleIntent });
			type("");
			press("Enter");
			expect(onStyleIntent.mock.calls).toEqual([
				[{ kind: "link", url: undefined }, true],
			]);
			expect(inputOf().value).toBe("");
		});
	});

	describe("text that makes no URL", () => {
		it("stays typed on Enter, with the reason, until the text changes", () => {
			const onStyleIntent = vi.fn();
			const onClose = vi.fn();
			renderFocused({ link: linkOf(URL), onStyleIntent, onClose });
			type("javascript:alert(1)");
			press("Enter");

			const input = inputOf();
			expect(input.value).toBe("javascript:alert(1)");
			expect(input.getAttribute("aria-invalid")).toBe("true");
			const reasonId = input.getAttribute("aria-describedby") ?? "";
			expect(document.getElementById(reasonId)?.textContent).toBe(refusal);
			expect(document.activeElement).toBe(input);
			expect(onClose).not.toHaveBeenCalled();
			expect(onStyleIntent).not.toHaveBeenCalled();

			type("javascript:alert(12)");
			expect(input.getAttribute("aria-invalid")).toBe("false");
			expect(container?.textContent).not.toContain(refusal);
		});

		it.each([
			["a blur", blur],
			["a press outside", pressOutside],
		])("is dropped on %s, the selection's link shown again", (_case, leave) => {
			const onStyleIntent = vi.fn();
			renderFocused({ link: linkOf(URL), onStyleIntent });
			type("docs");
			press("Enter");
			leave();
			expect(inputOf().value).toBe(URL);
			expect(inputOf().getAttribute("aria-invalid")).toBe("false");
			expect(onStyleIntent).not.toHaveBeenCalled();
		});
	});

	it("Escape drops what is typed and gives the focus up, not reaching the canvas", () => {
		const onStyleIntent = vi.fn();
		const onClose = vi.fn();
		renderFocused({ link: linkOf(URL), onStyleIntent, onClose });
		const canvasKeys = recordCanvasKeys();
		type("example.org");
		const event = press("Escape");
		expect(inputOf().value).toBe(URL);
		expect(document.activeElement).not.toBe(inputOf());
		expect(onStyleIntent).not.toHaveBeenCalled();
		expect(canvasKeys).toEqual([]);
		expect(event.defaultPrevented).toBe(true);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it.each(["Enter", "Escape"])(
		"leaves %s to the IME while it is composing",
		(key) => {
			const onStyleIntent = vi.fn();
			const onClose = vi.fn();
			renderFocused({ link: linkOf(undefined), onStyleIntent, onClose });
			type("example.com");
			const event = press(key, { isComposing: true });
			expect(event.defaultPrevented).toBe(false);
			expect(inputOf().value).toBe("example.com");
			expect(document.activeElement).toBe(inputOf());
			expect(onStyleIntent).not.toHaveBeenCalled();
			expect(onClose).not.toHaveBeenCalled();
		},
	);

	describe("closing the panel it opens in", () => {
		it.each([
			["a URL written", "example.org"],
			["the same URL", URL],
		])("happens on Enter with %s", (_case, typed) => {
			const onClose = vi.fn();
			renderFocused({ link: linkOf(URL), onClose });
			type(typed);
			press("Enter");
			expect(onClose).toHaveBeenCalledTimes(1);
		});

		it("does not happen on leaving it", () => {
			const onClose = vi.fn();
			renderFocused({ link: linkOf(URL), onClose });
			type("example.org");
			pressOutside();
			blur();
			expect(onClose).not.toHaveBeenCalled();
		});
	});

	describe("showing the selection's link", () => {
		it("states the one URL, with no placeholder", () => {
			render(<Field link={linkOf(URL)} />);
			expect(inputOf().value).toBe(URL);
			expect(inputOf().placeholder).toBe("");
		});

		it("states that the links disagree in the placeholder", () => {
			render(<Field link={TWO_LINKS} />);
			expect(inputOf().value).toBe("");
			expect(inputOf().placeholder).toBe(
				defaultCanvasMessages.propertyPanelMixed,
			);
		});

		it("drops what is typed and refused once another object is selected, neither being linked", () => {
			const onStyleIntent = vi.fn();
			renderFocused({ link: linkOf(undefined), onStyleIntent });
			type("docs");
			press("Enter");
			render(
				<Field
					link={linkOf(undefined)}
					onStyleIntent={onStyleIntent}
					selection={selectionOf(["b"])}
				/>,
			);
			expect(inputOf().value).toBe("");
			expect(inputOf().getAttribute("aria-invalid")).toBe("false");
			expect(onStyleIntent).not.toHaveBeenCalled();
		});

		it("keeps what is typed while the selection is only restated", () => {
			renderFocused({ link: linkOf(undefined) });
			type("exam");
			render(<Field link={linkOf(undefined)} selection={selectionOf(["a"])} />);
			expect(inputOf().value).toBe("exam");
		});
	});

	describe("Open and Remove", () => {
		it("opens the selection's link in a new tab, out of the canvas's gestures", () => {
			render(<Field link={linkOf(URL)} />);
			type("example.org");
			const anchor = openAnchor();
			expect(anchor?.getAttribute("href")).toBe(URL);
			expect(anchor?.getAttribute("target")).toBe("_blank");
			expect(anchor?.getAttribute("rel")).toBe("noopener noreferrer");
			expect(anchor?.closest('[data-gesture="none"]')).not.toBeNull();
		});

		it.each<[string, LinkValue, boolean, boolean]>([
			["one link beside unlinked text", PARTLY_LINKED, true, true],
			["two links", TWO_LINKS, false, true],
			["no link", linkOf(undefined), false, false],
			[
				"a link that may not be opened",
				linkOf("javascript:alert(1)"),
				false,
				true,
			],
		])("%s: Open %s, Remove %s", (_case, link, isOpenable, isRemovable) => {
			render(<Field link={link} />);
			expect(openAnchor() !== null).toBe(isOpenable);
			expect(removeButton() !== null).toBe(isRemovable);
		});

		it("Remove takes the link off as one edit, dropping what is typed, and closes the panel", () => {
			const onStyleIntent = vi.fn();
			const onClose = vi.fn();
			renderFocused({ link: linkOf(URL), onStyleIntent, onClose });
			type("example.org");
			click(removeButton()!);
			expect(onStyleIntent.mock.calls).toEqual([
				[{ kind: "link", url: undefined }, true],
			]);
			expect(onClose).toHaveBeenCalledTimes(1);
			expect(document.activeElement).not.toBe(inputOf());
		});

		it("in the sidebar Remove leaves the focus in the field", () => {
			renderFocused({ link: linkOf(URL) });
			click(removeButton()!);
			expect(inputOf().value).toBe("");
			expect(document.activeElement).toBe(inputOf());
		});

		it("pressing Open commits nothing", () => {
			const onStyleIntent = vi.fn();
			renderFocused({ link: linkOf(URL), onStyleIntent });
			type("example.org");
			click(openAnchor()!);
			expect(onStyleIntent).not.toHaveBeenCalled();
			expect(inputOf().value).toBe("example.org");
		});
	});

	describe.each<[string, () => HTMLElement | null]>([
		["Open", openAnchor],
		["Remove", removeButton],
	])("a key pressed on %s", (_name, findButton) => {
		/** The field over linked text, the focus moved on to the button. */
		const renderOnButton = (props: Omit<FieldProps, "link">): HTMLElement => {
			renderFocused({ link: linkOf(URL), ...props });
			const button = findButton();
			if (button === null) {
				throw new Error("the field did not render the button");
			}
			act(() => {
				button.focus();
			});
			expect(document.activeElement).toBe(button);
			return button;
		};

		it.each<[string, (() => void) | undefined]>([
			["the floating menu, closing it", vi.fn()],
			["the sidebar", undefined],
		])(
			"gives the focus up on Escape in %s, not reaching the canvas",
			(_case, onClose) => {
				const onStyleIntent = vi.fn();
				const button = renderOnButton({ onStyleIntent, onClose });
				const canvasKeys = recordCanvasKeys();
				const event = press("Escape", { target: button });
				expect(event.defaultPrevented).toBe(true);
				expect(canvasKeys).toEqual([]);
				expect(document.activeElement).toBe(document.body);
				expect(onStyleIntent).not.toHaveBeenCalled();
				if (onClose !== undefined) {
					expect(onClose).toHaveBeenCalledTimes(1);
				}
			},
		);

		it("is the browser's for Enter and Tab, and the canvas's for a shortcut", () => {
			const onClose = vi.fn();
			const button = renderOnButton({ onClose });
			const canvasKeys = recordCanvasKeys();
			const pressed = [
				press("Enter", { target: button }),
				press("Tab", { target: button }),
				press("Tab", { target: button, shiftKey: true }),
				// Commits the text being edited (CommitTextEditCommand).
				press("Enter", { target: button, ctrlKey: true }),
				press("Enter", { target: button, metaKey: true }),
				press("Delete", { target: button }),
			];
			expect(pressed.some((event) => event.defaultPrevented)).toBe(false);
			expect(canvasKeys).toEqual(["Ctrl+Enter", "Cmd+Enter", "Delete"]);
			expect(document.activeElement).toBe(button);
			expect(onClose).not.toHaveBeenCalled();
		});
	});

	describe("taking the focus", () => {
		it("happens once asked, the URL selected, and is reported", () => {
			const onFocused = vi.fn();
			render(<Field link={linkOf(URL)} onFocused={onFocused} />);
			expect(document.activeElement).not.toBe(inputOf());

			render(
				<Field link={linkOf(URL)} onFocused={onFocused} isFocusRequested />,
			);
			const input = inputOf();
			expect(document.activeElement).toBe(input);
			expect([input.selectionStart, input.selectionEnd]).toEqual([
				0,
				URL.length,
			]);
			expect(onFocused).toHaveBeenCalledTimes(1);
		});

		it.each([
			["is kept from scrolling the page in the floating menu", () => {}, true],
			["scrolls the sidebar's field into view", undefined, false],
		])("%s", (_case, onClose, preventScroll) => {
			const focus = vi.spyOn(HTMLInputElement.prototype, "focus");
			render(
				<Field link={linkOf(undefined)} onClose={onClose} isFocusRequested />,
			);
			expect(focus).toHaveBeenCalledWith({ preventScroll });
			focus.mockRestore();
		});
	});
});
