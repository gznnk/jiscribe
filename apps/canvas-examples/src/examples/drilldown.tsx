import type { StencilBarOptions, ToolbarSection } from "@jiscribe/canvas";
import {
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION,
	DEFAULT_TOOLBAR_SIDEBARS_SECTION,
	DEFAULT_TOOLBAR_VIEW_SECTION,
} from "@jiscribe/canvas";
import { useEffect, useState } from "react";

import { initialConfig, pluginParser, stencilLibrarySections } from "./plugins";
import { DrilldownCanvas } from "../drilldown/DrilldownCanvas";

const toolbarSections: ToolbarSection[] = [
	DEFAULT_TOOLBAR_VIEW_SECTION,
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION,
	DEFAULT_TOOLBAR_SIDEBARS_SECTION,
];

const stencilBar: StencilBarOptions = {
	presetIds: ["rect", "ellipse", "polygon", "polyline", "text", "canvas"],
};

const link = (id: string, source: string, target: string, text?: string) => ({
	id,
	type: "connector",
	points: [],
	source: {
		owner: { id: source },
		anchor: { kind: "connectPoint", id: "rightCenter" },
	},
	target: {
		owner: { id: target },
		anchor: { kind: "connectPoint", id: "leftCenter" },
	},
	endArrow: "FilledTriangle",
	...(text === undefined ? {} : { label: { text, fontSize: 12 } }),
});

const buildDoc = () => {
	const result = pluginParser.parse(
		JSON.stringify({
			version: 1,
			root: [
				{
					id: "heading",
					type: "text",
					x: 80,
					y: 50,
					text: "Order system — each box below is a canvas",
					fontSize: 22,
					fontWeight: "bold",
					textAlign: "left",
				},
				{
					id: "request-flow",
					type: "canvas",
					x: 80,
					y: 120,
					width: 420,
					height: 200,
					doc: {
						version: 1,
						view: { padding: { top: 24, right: 24, bottom: 24, left: 24 } },
						root: [
							{
								id: "f-customer",
								type: "actor",
								x: 0,
								y: 40,
								width: 80,
								height: 100,
								text: "Customer",
							},
							{
								id: "f-api",
								type: "server",
								x: 220,
								y: 37,
								width: 85,
								height: 105,
								text: "api",
							},
							{
								id: "f-queue",
								type: "queue",
								x: 400,
								y: 55,
								width: 145,
								height: 68,
								text: "events",
							},
							{
								id: "f-worker",
								type: "gear",
								x: 640,
								y: 42,
								width: 95,
								height: 95,
								text: "worker",
							},
							link("f-1", "f-customer", "f-api", "POST /orders"),
							link("f-2", "f-api", "f-queue"),
							link("f-3", "f-queue", "f-worker"),
						],
					},
				},
				{
					id: "storage",
					type: "canvas",
					x: 600,
					y: 120,
					width: 300,
					height: 200,
					doc: {
						version: 1,
						view: { padding: { top: 24, right: 24, bottom: 24, left: 24 } },
						root: [
							{
								id: "s-db",
								type: "db",
								x: 0,
								y: 20,
								width: 130,
								height: 110,
								text: "orders",
							},
							{
								id: "s-order",
								type: "record",
								x: 220,
								y: 17,
								width: 200,
								height: 116,
								text: {
									name: { text: "Order" },
									attributes: {
										text: [
											"id: uuid",
											"customer: string",
											"total: number",
											"status: enum",
										],
									},
								},
							},
							link("s-1", "s-db", "s-order"),
						],
					},
				},
				{
					id: "note",
					type: "sticky",
					x: 380,
					y: 390,
					width: 220,
					height: 110,
					text: "Double-click a canvas to open it. Escape comes back.",
				},
				link("page-link", "request-flow", "storage", "stores"),
			],
		}),
	);
	if (result.kind !== "ok") {
		throw new Error(`invalid drilldown doc: ${JSON.stringify(result)}`);
	}
	return result.doc;
};

const drilldownDoc = buildDoc();

/** PROTOTYPE: a `canvas` object opens on a canvas of its own (see DrilldownCanvas). */
export function DrilldownExample() {
	const [hostDoc, setHostDoc] = useState(drilldownDoc);
	useEffect(() => {
		(window as { pushDoc?: unknown }).pushDoc = setHostDoc;
	}, []);
	return (
		<DrilldownCanvas
			doc={hostDoc}
			initialConfig={initialConfig}
			toolbarSections={toolbarSections}
			stencilBar={stencilBar}
			stencilLibrarySections={stencilLibrarySections}
			ref={(handle) => {
				// For poking at the canvas in view from the console and the checks.
				(window as { activeCanvas?: unknown }).activeCanvas = handle;
			}}
			onCommit={(doc) => {
				(window as { fileDoc?: unknown }).fileDoc = doc;
			}}
		/>
	);
}
