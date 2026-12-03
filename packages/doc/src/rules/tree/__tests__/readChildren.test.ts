import { describe, expect, it } from "vitest";

import { presetDefinitionsWithColumn } from "./support/columnDefinition";
import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { readChildren } from "../readChildren";

const builtinDefinitions = resolveDocDefinitions(undefined);

const rect = (id: string): ObjectDoc => ({ id, type: "rect" }) as ObjectDoc;

const holding = (type: string, children: unknown): ObjectDoc =>
	({ id: "p", type, children }) as unknown as ObjectDoc;

describe("readChildren", () => {
	it("returns a group's own children array", () => {
		const children = [rect("a"), rect("b")];

		expect(readChildren(holding("group", children), builtinDefinitions)).toBe(
			children,
		);
	});

	it("reads nothing out of an object of a type the definitions do not know", () => {
		expect(
			readChildren(holding("hexagram", [rect("a")]), builtinDefinitions),
		).toEqual([]);
	});

	it("reads nothing out of a known type carrying a `children` field it does not declare", () => {
		// Through presetDefinitions: a plugin's type may not name `children` at all
		// (checkPluginObjectDefinition).
		const definitions = resolveDocDefinitions({
			presetDefinitions: {
				card: {
					features: { type: "card", geometry: "rect", transform: true },
					extraKeys: ["children"],
					validateDoc: () => [],
				},
			},
		});

		expect(readChildren(holding("card", [rect("a")]), definitions)).toEqual([]);
	});

	it("reads nothing out of a `children` that is not an array", () => {
		expect(
			readChildren(holding("group", { a: rect("a") }), builtinDefinitions),
		).toEqual([]);
	});

	it("follows the declaration, not the type name", () => {
		const children = [rect("a")];

		expect(
			readChildren(
				holding("column", children),
				resolveDocDefinitions({
					presetDefinitions: presetDefinitionsWithColumn(true),
				}),
			),
		).toBe(children);
		expect(
			readChildren(
				holding("column", children),
				resolveDocDefinitions({
					presetDefinitions: presetDefinitionsWithColumn(false),
				}),
			),
		).toEqual([]);
	});
});
