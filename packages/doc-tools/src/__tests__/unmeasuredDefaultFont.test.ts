import { DEFAULT_FONT_FAMILY, resolveRunFontFamily } from "@jiscribe/doc";
import { expect, it, vi } from "vitest";

import { diagnoseDoc } from "../diagnoseDoc";
import type * as fontSourcePackages from "../measure/fontSourcePackages";
import { validateDoc } from "../validateDoc";

// An install without the font packages: no stack is measured, the default
// family's included.
vi.mock("../measure/fontSourcePackages", async (importOriginal) => ({
	...(await importOriginal<typeof fontSourcePackages>()),
	isFontStackMeasured: () => false,
}));

/** Each stack the diagnosis calls unmeasured, with the ids it names for it. */
const findUnmeasuredStacks = (root: Record<string, unknown>[]) =>
	diagnoseDoc(validateDoc(JSON.stringify({ version: 1, root })).doc!).flatMap(
		({ message }) => {
			const found = /^fontFamily "(.*)" names .*: (.*);/.exec(message);
			return found === null ? [] : [found.slice(1)];
		},
	);

it("names the objects drawn in the default family when its font files are missing", () => {
	expect(
		findUnmeasuredStacks([
			{
				id: "plain",
				type: "rect",
				x: 0,
				y: 0,
				width: 300,
				height: 100,
				text: "a",
			},
			{
				id: "styled",
				type: "rect",
				x: 400,
				y: 0,
				width: 300,
				height: 100,
				text: [{ text: "b", fontFamily: '"Klee One", cursive' }],
			},
			{ id: "empty", type: "rect", x: 800, y: 0, width: 300, height: 100 },
		]),
	).toEqual([
		[DEFAULT_FONT_FAMILY, "plain"],
		['"Klee One", cursive', "styled"],
	]);
});

it("names inline code under the monospace family it is drawn in, beside the family around it", () => {
	const box = { type: "rect", x: 0, y: 0, width: 300, height: 100 };
	expect(
		findUnmeasuredStacks([
			{ ...box, id: "code", text: [{ text: "a" }, { text: "b", code: true }] },
			{
				...box,
				id: "restyled",
				x: 400,
				text: [{ text: "b", code: true, fontFamily: "serif" }],
			},
		]),
	).toEqual([
		[DEFAULT_FONT_FAMILY, "code"],
		[resolveRunFontFamily({ code: true }), "code"],
		["serif", "restyled"],
	]);
});
