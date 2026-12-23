// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { defaultCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessages";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { createPlaceableStencils } from "../../../../../utils/createPlaceableStencils";
import { RectIcon } from "../../../../objects/primitives/RectIcon";
import type { StencilCategory } from "../../../../objects/StencilCategory";
import { basicStencilCategory } from "../../../../objects/StencilCategory";
import { useResolvedStencilLibrary } from "../useResolvedStencilLibrary";

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

type ResolvedLibrary = ReturnType<typeof useResolvedStencilLibrary>;

/** What the hook answers for the host's `sections`, with the person inside a canvas object or not. */
const resolveLibrary = (
	sections: readonly StencilCategory[] | undefined,
	isCanvasEntered: boolean,
): ResolvedLibrary => {
	const stencil = createPlaceableStencils(
		createTestRegistries(),
		isCanvasEntered,
	);
	let resolved: ResolvedLibrary | null = null;
	const Probe = (): null => {
		resolved = useResolvedStencilLibrary(
			sections,
			stencil,
			defaultCanvasMessages,
			"en",
		);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	act(() => {
		root.render(<Probe />);
	});
	if (resolved === null) {
		throw new Error("the hook did not run");
	}
	return resolved;
};

/** Each section as its id, its listed presets and those of its "show all" groups. */
const listedIdsOf = ({ librarySections }: ResolvedLibrary) =>
	librarySections.map(({ category, presets, browseGroups }) => ({
		id: category.id,
		presetIds: presets.map((preset) => preset.id),
		browseIds: browseGroups.map(({ presets: groupPresets }) =>
			groupPresets.map((preset) => preset.id),
		),
	}));

describe("useResolvedStencilLibrary", () => {
	const sections: StencilCategory[] = [
		{
			...basicStencilCategory,
			browseGroups: [
				{ id: "mixed", label: "Mixed", presetIds: ["rect", "canvas"] },
				{ id: "frames", label: "Frames", presetIds: ["canvas"] },
			],
		},
		{ id: "frames", label: "Frames", icon: RectIcon, presetIds: ["canvas"] },
	];

	it("lists a canvas where the host's sections name it", () => {
		expect(listedIdsOf(resolveLibrary(sections, false))).toEqual([
			{
				id: "basic",
				presetIds: ["rect", "ellipse", "polyline", "polygon", "text", "canvas"],
				browseIds: [["rect", "canvas"], ["canvas"]],
			},
			{ id: "frames", presetIds: ["canvas"], browseIds: [] },
		]);
	});

	it("inside a canvas object lists none, the groups and sections it alone filled dropped", () => {
		expect(listedIdsOf(resolveLibrary(sections, true))).toEqual([
			{
				id: "basic",
				presetIds: ["rect", "ellipse", "polyline", "polygon", "text"],
				browseIds: [["rect"]],
			},
		]);
	});

	it("inside a canvas object neither lists nor finds one in the default library", () => {
		const [outside] = resolveLibrary(undefined, false).librarySections;
		expect(outside.category.presetIds).toContain("canvas");
		expect(outside.category.search?.("canvas")).toEqual({
			presetIds: ["canvas"],
			matchCount: 1,
		});

		const [inside] = resolveLibrary(undefined, true).librarySections;
		expect(inside.category.presetIds).toContain("rect");
		expect(inside.category.presetIds).not.toContain("canvas");
		expect(inside.category.search?.("canvas")).toEqual({
			presetIds: [],
			matchCount: 0,
		});
	});

	/** What drops the id a category's own `search` answers. */
	it("inside a canvas object looks up no canvas", () => {
		expect(
			resolveLibrary(sections, false).resolveLibraryPreset("canvas")?.id,
		).toBe("canvas");
		const { resolveLibraryPreset } = resolveLibrary(sections, true);
		expect(resolveLibraryPreset("canvas")).toBeUndefined();
		expect(resolveLibraryPreset("rect")?.id).toBe("rect");
	});
});
