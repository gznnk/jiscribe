// @vitest-environment jsdom

import { richTextToPlain } from "@jiscribe/doc/rules/text/rich/richText";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { createObjectComponentRegistry } from "../../../objects/registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../objects/registry/ObjectComponentRegistryContext";
import { ObjectsRenderer } from "../ObjectsRenderer";

/**
 * Which connector is told its label is open in the editor, and that telling it
 * leaves the other connectors' elements alone. ConnectorRenderer is replaced by
 * a probe recording what each connector was drawn with.
 */

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Every render of a connector, in order, with its label text and whether its label was being edited. */
const connectorRenders = vi.hoisted(
	() => [] as { id: string; text: string; isLabelEditing: boolean }[],
);

vi.mock("../ConnectorRenderer", () => ({
	ConnectorRenderer: ({
		connectorState,
		isLabelEditing,
	}: {
		connectorState: ConnectorState;
		isLabelEditing?: boolean;
	}) => {
		connectorRenders.push({
			id: connectorState.id,
			text: richTextToPlain(connectorState.text.label.text),
			isLabelEditing: isLabelEditing ?? false,
		});
		return null;
	},
}));

const makeRect = (id: string, cx: number): ObjectState =>
	({ id, type: "rect", cx, cy: 0, width: 20, height: 20 }) as ObjectState;

const makeConnector = (id: string, labelText = ""): ObjectState =>
	({
		id,
		type: "connector",
		source: { owner: { id: "r1" }, anchor: { kind: "center" } },
		target: { owner: { id: "r2" }, anchor: { kind: "center" } },
		routing: "straight",
		points: [],
		...connectorLabelToState({ text: labelText }),
	}) as unknown as ObjectState;

const OBJECTS = {
	r1: makeRect("r1", 0),
	r2: makeRect("r2", 200),
	c1: makeConnector("c1"),
	c2: makeConnector("c2"),
};

const registry = createObjectComponentRegistry();
registry.register("rect", () => null);

let root: Root;

beforeEach(() => {
	root = createRoot(document.createElement("div"));
	connectorRenders.length = 0;
});

afterEach(() => {
	act(() => root.unmount());
});

/** Draws the objects, the edited connector's draft grafted on as useTextEditSession grafts it. */
const draw = (textEditObjectId?: string, draftText?: string): void => {
	const objects =
		textEditObjectId === undefined || draftText === undefined
			? OBJECTS
			: {
					...OBJECTS,
					[textEditObjectId]: makeConnector(textEditObjectId, draftText),
				};
	act(() =>
		root.render(
			<ObjectComponentRegistryContext value={registry}>
				<svg>
					<ObjectsRenderer
						objects={objects}
						rootIds={Object.keys(objects)}
						textEditObjectId={textEditObjectId}
					/>
				</svg>
			</ObjectComponentRegistryContext>,
		),
	);
};

/** The renders since `from`, as `id: text` with `*` marking a label open in the editor. */
const rendersSince = (from: number): string[] =>
	connectorRenders
		.slice(from)
		.map(
			({ id, text, isLabelEditing }) =>
				`${id}: ${text}${isLabelEditing ? "*" : ""}`,
		);

describe("ObjectsRenderer - a connector's label open in the editor", () => {
	it("tells the edited connector alone, leaving the others undrawn", () => {
		draw();
		expect(rendersSince(0)).toEqual(["c1: ", "c2: "]);

		const opened = connectorRenders.length;
		draw("c1");
		expect(rendersSince(opened)).toEqual(["c1: *"]);

		const typed = connectorRenders.length;
		draw("c1", "a");
		expect(rendersSince(typed)).toEqual(["c1: a*"]);

		const closed = connectorRenders.length;
		draw();
		expect(rendersSince(closed)).toEqual(["c1: "]);
	});
});
