// @vitest-environment jsdom

import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { CanvasSidebarsState } from "../../CanvasTypes";
import type { CanvasConfig } from "../../registries";
import type { FileScreen } from "../useFileScreen";
import { useFileScreen } from "../useFileScreen";

/**
 * What a screen is mounted with: the host's own words for the first, for one taking
 * its place what the person left behind.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const docOf = (...types: string[]): CanvasDoc => ({
	version: 1,
	root: types.map(
		(type) => ({ id: type, type, children: [] }) as unknown as ObjectDoc,
	),
});
const page = docOf("page");
const drawing = docOf("rect");

type ProbeProps = {
	doc: CanvasDoc;
	autoFocus?: boolean;
	initialConfig?: CanvasConfig;
};

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

const renderHook = (props: ProbeProps) => {
	let screen!: FileScreen;
	const left = {
		isFocusInside: false,
		sidebars: null as CanvasSidebarsState | null,
	};
	const Probe = ({ doc, autoFocus = true, initialConfig }: ProbeProps) => {
		screen = useFileScreen({
			doc,
			autoFocus,
			initialConfig,
			readIsFocusInside: () => left.isFocusInside,
			readLastSidebars: () => left.sidebars,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const rerender = (nextProps: ProbeProps) => {
		act(() => {
			root.render(
				<StrictMode>
					<Probe {...nextProps} />
				</StrictMode>,
			);
		});
	};
	rerender(props);
	return { left, rerender, readScreen: () => screen };
};

const viewport = { minX: 0, minY: 40, zoom: 1 };
const firstSidebars = { isExpanded: true };
const leftSidebars: CanvasSidebarsState = {
	isExpanded: false,
	left: { isOpen: true },
	right: { isOpen: false },
	panels: {
		stencilLibrary: { collapsedSectionIds: ["basic"] },
		properties: { collapsedSectionIds: [] },
	},
};

describe("useFileScreen", () => {
	it("mounts the first screen with what the host passed", () => {
		const initialConfig = { viewport, sidebars: firstSidebars };
		const hook = renderHook({ doc: page, autoFocus: false, initialConfig });
		expect(hook.readScreen()).toEqual({
			kind: "page",
			autoFocus: false,
			initialConfig,
		});
	});

	it("holds on to the first initialConfig, for the choice of the screen as well", () => {
		const initialConfig = { objectTypes: ["rect" as const, "page" as const] };
		const hook = renderHook({ doc: page, initialConfig });
		hook.rerender({ doc: page, initialConfig: { objectTypes: ["rect"] } });
		expect(hook.readScreen().kind).toBe("page");
		expect(hook.readScreen().initialConfig).toBe(initialConfig);

		hook.rerender({ doc: drawing, initialConfig: { objectTypes: [] } });
		expect(hook.readScreen().initialConfig?.objectTypes).toEqual([
			"rect",
			"page",
		]);
	});

	it("gives the next screen no viewport, which was for the document before", () => {
		const hook = renderHook({ doc: page, initialConfig: { viewport } });
		hook.rerender({ doc: drawing, initialConfig: { viewport } });
		expect(hook.readScreen().kind).toBe("canvas");
		expect(hook.readScreen().initialConfig?.viewport).toBeUndefined();
	});

	it("gives the next screen the focus if the leaving one had it, whatever autoFocus says", () => {
		const hook = renderHook({ doc: page, autoFocus: false });
		hook.left.isFocusInside = true;
		hook.rerender({ doc: drawing, autoFocus: false });
		expect(hook.readScreen().autoFocus).toBe(true);

		hook.left.isFocusInside = false;
		hook.rerender({ doc: page, autoFocus: true });
		expect(hook.readScreen().autoFocus).toBe(false);
	});

	it("opens the sidebars as they were left, or as at first when none was touched", () => {
		const initialConfig = { sidebars: firstSidebars };
		const hook = renderHook({ doc: drawing, initialConfig });
		hook.rerender({ doc: page, initialConfig });
		hook.rerender({ doc: drawing, initialConfig });
		expect(hook.readScreen().initialConfig?.sidebars).toBe(firstSidebars);

		hook.left.sidebars = leftSidebars;
		hook.rerender({ doc: page, initialConfig });
		hook.rerender({ doc: drawing, initialConfig });
		expect(hook.readScreen().initialConfig?.sidebars).toBe(leftSidebars);
	});

	it("stays as it is while the document stays of its kind", () => {
		const hook = renderHook({ doc: page });
		hook.rerender({ doc: drawing });
		const { initialConfig } = hook.readScreen();
		hook.left.isFocusInside = true;
		hook.rerender({ doc: docOf("rect", "ellipse") });
		expect(hook.readScreen().autoFocus).toBe(false);
		expect(hook.readScreen().initialConfig).toBe(initialConfig);
	});
});
