// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { SelectionControlProps } from "../../SelectionControlTypes";
import { SelectionControlsLayer } from "../SelectionControlsLayer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type ProbeState = ObjectState & { isBroken: boolean };

/** Throws for a broken object, as a grip laid out by a layout that throws does. */
const Grip = ({ object, action }: SelectionControlProps<ProbeState>) => {
	if (object.isBroken) {
		throw new Error("no layout");
	}
	return <rect data-action={action} />;
};

const Plain = ({ action }: SelectionControlProps<ProbeState>) => (
	<rect data-action={action} />
);

const registries = createTestRegistries();
registries.selectionControl.register<ProbeState>("probe", [
	{ name: "grip", Component: Grip, handle: () => null },
	{ name: "plain", Component: Plain, handle: () => null },
]);

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	container = document.createElement("div");
	root = createRoot(container);
	vi.spyOn(console, "warn").mockImplementation(() => {});
	// React reports every caught error on its own; that noise is not under test.
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	act(() => root.unmount());
	vi.restoreAllMocks();
});

/** Draws the controls of the object, selected alone, and reads back which are there. */
const drawControls = (object: ProbeState): string[] => {
	act(() =>
		root.render(
			<CanvasRegistriesContext value={registries}>
				<svg>
					<SelectionControlsLayer
						layer="aboveHandles"
						selection={selectionOf([object.id])}
						objects={{ [object.id]: object }}
						isTextEditing={false}
						selectionDragKind={null}
					/>
				</svg>
			</CanvasRegistriesContext>,
		),
	);
	return [...container.querySelectorAll("[data-action]")].map(
		(element) => element.getAttribute("data-action") ?? "",
	);
};

const probe = (isBroken: boolean): ProbeState => ({
	id: "a",
	type: "probe",
	isBroken,
});

describe("SelectionControlsLayer", () => {
	it("leaves out a control that throws, with one warning, and draws the others", () => {
		const broken = probe(true);
		expect(drawControls(broken)).toEqual(["selection:probe:plain"]);
		expect(drawControls(broken)).toEqual(["selection:probe:plain"]);

		expect(console.warn).toHaveBeenCalledTimes(1);
		expect(console.warn).toHaveBeenCalledWith(
			"[Canvas] the control selection:probe:grip of probe a could not be drawn: no layout",
		);
	});

	it("draws the control again once the object's state is replaced", () => {
		drawControls(probe(true));
		expect(drawControls(probe(false))).toEqual([
			"selection:probe:grip",
			"selection:probe:plain",
		]);
	});
});
