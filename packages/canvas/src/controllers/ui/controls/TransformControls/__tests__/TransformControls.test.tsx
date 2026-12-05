// @vitest-environment jsdom

import type { TransformedFrame } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { ObjectTransformHandles } from "../../ObjectTransformHandlesRegistry";
import { TransformControls } from "../TransformControls";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const frame: TransformedFrame = {
	cx: 50,
	cy: 25,
	width: 100,
	height: 50,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
};

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

/** The `data-action` of every resize handle drawn for `handles`, sorted. */
const drawnResizeActions = (handles: ObjectTransformHandles): string[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	const mounted = createRoot(container);
	root = mounted;
	act(() => {
		mounted.render(
			<svg>
				<TransformControls frame={frame} handles={handles} rotatable={false} />
			</svg>,
		);
	});
	return [...container.querySelectorAll("[data-action^='resize:']")]
		.map((element) => element.getAttribute("data-action") ?? "")
		.sort();
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("TransformControls", () => {
	it.each<[string, ObjectTransformHandles, string[]]>([
		[
			"every handle",
			{ resize: true },
			[
				"resize:bottomCenter",
				"resize:bottomLeft",
				"resize:bottomRight",
				"resize:leftCenter",
				"resize:rightCenter",
				"resize:topCenter",
				"resize:topLeft",
				"resize:topRight",
			],
		],
		[
			"the two side handles",
			{ resize: "width" },
			["resize:leftCenter", "resize:rightCenter"],
		],
		["the bottom handle alone", { resize: "bottom" }, ["resize:bottomCenter"]],
		["no handle", { resize: false }, []],
	])("draws %s", (_name, handles, actions) => {
		expect(drawnResizeActions(handles)).toEqual(actions);
	});
});
