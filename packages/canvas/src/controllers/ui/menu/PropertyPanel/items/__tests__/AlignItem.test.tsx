// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { CanvasLocaleContext } from "../../../../../../foundation/i18n/CanvasLocaleContext";
import { defaultCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessages";
import { CanvasMessagesContext } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import { jaCanvasMessages } from "../../../../../../foundation/i18n/jaCanvasMessages";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createInitialControllerState } from "../../../../../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../../registries/CanvasRegistriesContext";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { AlignItem } from "../AlignItem";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const rectDoc = (id: string, x: number): unknown => ({
	id,
	type: "rect",
	x,
	y: 0,
	width: 10,
	height: 10,
});

const threeRectsDoc = {
	version: 1,
	root: [rectDoc("a", 0), rectDoc("b", 50), rectDoc("c", 100)],
} as unknown as CanvasDoc;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const render = ({
	selectedIds = ["a", "b", "c"],
	locale = "en",
	messages = defaultCanvasMessages,
	registries = createTestRegistries(),
}: {
	selectedIds?: string[];
	locale?: string;
	messages?: typeof defaultCanvasMessages;
	registries?: CanvasRegistries;
} = {}): HTMLDivElement => {
	const canvasState: CanvasControllerState = {
		...createInitialControllerState(threeRectsDoc, registries),
		selection: selectionOf(selectedIds),
	};
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<CanvasLocaleContext.Provider value={locale}>
					<CanvasMessagesContext.Provider value={messages}>
						<AlignItem canvasState={canvasState} />
					</CanvasMessagesContext.Provider>
				</CanvasLocaleContext.Provider>
			</CanvasRegistriesContext.Provider>,
		);
	});
	return container;
};

const buttonsOf = (element: HTMLElement): HTMLButtonElement[] => [
	...element.querySelectorAll("button"),
];

/** Text of each row's label column, the first cell PropertyRow draws. */
const rowLabelsOf = (element: HTMLElement): (string | null | undefined)[] =>
	[...element.children].map((row) => row.firstElementChild?.textContent);

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("AlignItem", () => {
	it("draws the align row, then the distribute row, each button naming its command", () => {
		const element = render();

		expect(rowLabelsOf(element)).toEqual(["Align", "Distribute"]);
		expect(
			buttonsOf(element).map((button) => [
				button.getAttribute("data-action"),
				button.title,
				button.getAttribute("aria-label"),
			]),
		).toEqual([
			["command:alignLeft", "Align Left", "Align Left"],
			[
				"command:alignHorizontalCenter",
				"Align Horizontal Center",
				"Align Horizontal Center",
			],
			["command:alignRight", "Align Right", "Align Right"],
			["command:alignTop", "Align Top", "Align Top"],
			[
				"command:alignVerticalCenter",
				"Align Vertical Center",
				"Align Vertical Center",
			],
			["command:alignBottom", "Align Bottom", "Align Bottom"],
			[
				"command:distributeHorizontally",
				"Distribute Horizontally",
				"Distribute Horizontally",
			],
			[
				"command:distributeVertically",
				"Distribute Vertically",
				"Distribute Vertically",
			],
		]);
	});

	it("reads the row labels and tooltips in Japanese", () => {
		const element = render({ locale: "ja", messages: jaCanvasMessages });

		expect(rowLabelsOf(element)).toEqual(["揃える", "等間隔"]);
		expect(buttonsOf(element).map(({ title }) => title)).toEqual([
			"左揃え",
			"左右中央揃え",
			"右揃え",
			"上揃え",
			"上下中央揃え",
			"下揃え",
			"左右に等間隔で配置",
			"上下に等間隔で配置",
		]);
	});

	it("enables every button for three objects", () => {
		expect(buttonsOf(render()).every(({ disabled }) => !disabled)).toBe(true);
	});

	it("disables rather than hides what cannot run on the selection", () => {
		const twoSelected = buttonsOf(render({ selectedIds: ["a", "b"] }));

		expect(twoSelected).toHaveLength(8);
		expect(twoSelected.map(({ disabled }) => disabled)).toEqual([
			...Array<boolean>(6).fill(false),
			true,
			true,
		]);
		expect(
			buttonsOf(render({ selectedIds: ["a"] })).every(
				({ disabled }) => disabled,
			),
		).toBe(true);
	});

	it("draws only the buttons of the commands left registered", () => {
		const element = render({
			registries: createCanvasRegistries({
				commands: ["alignTop", "distributeVertically"],
			}),
		});

		expect(
			buttonsOf(element).map((button) => button.getAttribute("data-action")),
		).toEqual(["command:alignTop", "command:distributeVertically"]);
	});

	it("drops a row none of whose commands is registered", () => {
		const element = render({
			registries: createCanvasRegistries({ commands: ["alignLeft"] }),
		});

		expect(rowLabelsOf(element)).toEqual(["Align"]);
	});

	it("draws nothing with none of them registered", () => {
		const element = render({
			registries: createCanvasRegistries({ commands: ["undo"] }),
		});

		expect(element.childElementCount).toBe(0);
	});
});
