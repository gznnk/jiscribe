import { builtinObjectDocDefinitions } from "@jiscribe/doc/definitions/builtin/builtinObjectDocDefinitions";
import { calcFullBoxTextRegion } from "@jiscribe/doc/rules/text/block/calcFullBoxTextRegion";
import { describe, it, expect } from "vitest";

import type { CanvasPlugin } from "../../../plugin/CanvasPlugin";
import { defineObject } from "../../../plugin/ObjectTypeDefinition";
import type { ObjectTypeDefinition } from "../../../plugin/ObjectTypeDefinition";
import type { Command } from "../../commands/CommandTypes";
import { createCanvasRegistries } from "../createCanvasRegistries";

// Minimal stand-in for a plugin object type (mirrors how plugin-container-shapes
// registers "container"), built entirely from the same `defineObject` builtins
// use so this suite has no dependency beyond this layer.
const buildFakeDefinition = (type: string): ObjectTypeDefinition =>
	defineObject({
		features: { type, geometry: "rect" },
		validateDoc: () => [],
		mapper: {
			toDoc: (state) => ({ id: state.id, type }),
			toState: (doc) => ({ id: doc.id, type }),
		},
		stateValidator: () => true,
		component: () => null,
		behavior: {
			moveByDelta: (state) => state,
			transformByGroup: (state) => state,
			rotateByGroup: (state) => state,
		},
		menu: [],
	});

/** Minimal stand-in for a plugin command: an id, and an execute that changes nothing. */
const buildFakeCommand = (id: string): Command => ({
	id,
	label: id,
	canExecute: () => true,
	execute: (state) => state,
});

describe("createCanvasRegistries", () => {
	describe("default (no config)", () => {
		it("registers every object type", () => {
			const registries = createCanvasRegistries();
			for (const type of ["rect", "ellipse", "polyline", "polygon"]) {
				expect(registries.objectMapper.getFeatures(type)).toBeDefined();
			}
			// gesture handlers are type-independent and always registered
			expect(
				registries.gestureHandler.getHandler("object-handler"),
			).toBeDefined();
		});

		it("registers all commands", () => {
			const registries = createCanvasRegistries();
			expect(registries.command.get("undo")).toBeDefined();
			expect(registries.command.get("redo")).toBeDefined();
			expect(registries.command.getAll().length).toBeGreaterThan(1);
		});
	});

	describe("restricted objectTypes", () => {
		it("only enables the listed types", () => {
			const registries = createCanvasRegistries({
				objectTypes: ["rect", "ellipse"],
			});
			expect(registries.objectMapper.getFeatures("rect")).toBeDefined();
			expect(registries.objectMapper.getFeatures("ellipse")).toBeDefined();
			expect(registries.objectMapper.getFeatures("polygon")).toBeUndefined();
			expect(registries.objectFactory.get("polygon")).toBeUndefined();
		});

		it("restricts the StencilLibrary presets to the enabled types", () => {
			const registries = createCanvasRegistries({ objectTypes: ["rect"] });
			const presetTypes = new Set(
				registries.stencil.all().map((preset) => preset.objectType),
			);
			expect(presetTypes.has("rect")).toBe(true);
			expect(presetTypes.has("ellipse")).toBe(false);
		});

		it("still registers all gesture handlers (type-independent)", () => {
			const registries = createCanvasRegistries({ objectTypes: ["rect"] });
			expect(
				registries.gestureHandler.getHandler("object-handler"),
			).toBeDefined();
			expect(
				registries.gestureHandler.getHandler("canvas-handler"),
			).toBeDefined();
		});
	});

	describe("restricted commands", () => {
		it("only registers the listed command ids", () => {
			const registries = createCanvasRegistries({ commands: ["undo"] });
			expect(registries.command.get("undo")).toBeDefined();
			expect(registries.command.get("redo")).toBeUndefined();
			expect(registries.command.getAll()).toHaveLength(1);
		});
	});

	describe("plugins", () => {
		it("registers a plugin's object types", () => {
			const starPlugin: CanvasPlugin = {
				id: "star-plugin",
				objects: { star: buildFakeDefinition("star") },
			};
			const registries = createCanvasRegistries({ plugins: [starPlugin] });
			expect(registries.objectMapper.getFeatures("star")).toBeDefined();
		});

		it("registers a plugin's text-edit overflow resolver, and only for that type", () => {
			const resolveSlotOverflow = (slotId: string) =>
				slotId === "name" ? ("grow" as const) : ("scroll" as const);
			const bandPlugin: CanvasPlugin = {
				id: "band-plugin",
				objects: {
					band: defineObject({
						...buildFakeDefinition("band"),
						textEditOverflow: resolveSlotOverflow,
					}),
				},
			};
			const registries = createCanvasRegistries({ plugins: [bandPlugin] });
			expect(registries.objectTextEditOverflow.get("band")).toBe(
				resolveSlotOverflow,
			);
			// A type that declares nothing stays on the default (scroll), which the
			// editor applies via resolveTextEditOverflow.
			expect(registries.objectTextEditOverflow.get("rect")).toBeUndefined();
		});

		it("registers a plugin's text-edit line-break resolver, and only for that type", () => {
			const resolveSlotLineBreaks = (slotId: string) =>
				slotId === "name" ? ("allow" as const) : ("reject" as const);
			const rowsPlugin: CanvasPlugin = {
				id: "rows-plugin",
				objects: {
					rows: defineObject({
						...buildFakeDefinition("rows"),
						textEditLineBreaks: resolveSlotLineBreaks,
					}),
				},
			};
			const registries = createCanvasRegistries({ plugins: [rowsPlugin] });
			expect(registries.objectTextEditLineBreaks.get("rows")).toBe(
				resolveSlotLineBreaks,
			);
			// A type that declares nothing stays on the default (allow), which the
			// editor applies via resolveTextEditLineBreaks.
			expect(registries.objectTextEditLineBreaks.get("rect")).toBeUndefined();
		});

		it("registers a plugin's svgDefs, and only for the type declaring it", () => {
			const HaloDefs = () => null;
			const haloPlugin: CanvasPlugin = {
				id: "halo-plugin",
				objects: {
					halo: defineObject({
						...buildFakeDefinition("halo"),
						svgDefs: HaloDefs,
					}),
					plain: buildFakeDefinition("plain"),
				},
			};
			const registries = createCanvasRegistries({ plugins: [haloPlugin] });
			// No built-in contributes to <defs>, so the plugin's entry is the only one.
			expect(registries.objectSvgDefs.all()).toEqual([
				{ type: "halo", Component: HaloDefs },
			]);
		});

		it("derives menu sections from features when menu is omitted", () => {
			const plugin: CanvasPlugin = {
				id: "boxy-plugin",
				objects: {
					boxy: defineObject({
						features: {
							type: "boxy",
							geometry: "rect",
							transform: true,
							stroke: true,
							fill: true,
							text: "body",
						},
						// The box holds the text, which is what lets a document leave
						// `height` out (supportsAutoHeight).
						textRegion: calcFullBoxTextRegion,
						validateDoc: () => [],
						mapper: {
							toDoc: (state) => ({ id: state.id, type: "boxy" }),
							toState: (doc) => ({ id: doc.id, type: "boxy" }),
						},
						stateValidator: () => true,
						component: () => null,
						behavior: {
							moveByDelta: (state) => state,
							transformByGroup: (state) => state,
							rotateByGroup: (state) => state,
						},
					}),
				},
			};
			const registries = createCanvasRegistries({ plugins: [plugin] });
			const sections = registries.objectMenu.getSections("boxy");
			expect(sections).toEqual([
				{
					id: "style",
					items: [
						{ type: "backgroundColor" },
						{ type: "borderColor" },
						{ type: "borderStyle", radius: false },
					],
				},
				{
					id: "text",
					items: [
						{ type: "font" },
						{ type: "textFormat" },
						{ type: "textAlignment" },
					],
				},
			]);
			// The box holds its text and nothing denies it, so the type may leave
			// `height` out and gets the switch (supportsAutoHeight) — in the
			// sidebar, which is the only place it is offered.
			expect(
				registries.propertyPanel
					.getSections("boxy")
					.find((section) => section.id === "layout")
					?.items.some((item) => item.type === "autoHeight"),
			).toBe(true);
		});

		it("keeps the sidebar's vertical-basis switch out of the menu of a type that insets its region", () => {
			const plugin: CanvasPlugin = {
				id: "capped-plugin",
				objects: {
					capped: defineObject({
						features: {
							type: "capped",
							geometry: "rect",
							transform: true,
							stroke: true,
							fill: true,
							text: "body",
							textVerticalBasis: true,
						},
						// A cap band the text stays below, as a cylinder has.
						textRegion: ({ width, height }) => ({
							x: -width / 2,
							y: -height / 2 + height * 0.2,
							width,
							height: height * 0.8,
						}),
						validateDoc: () => [],
						mapper: {
							toDoc: (state) => ({ id: state.id, type: "capped" }),
							toState: (doc) => ({ id: doc.id, type: "capped" }),
						},
						stateValidator: () => true,
						component: () => null,
						behavior: {
							moveByDelta: (state) => state,
							transformByGroup: (state) => state,
							rotateByGroup: (state) => state,
						},
					}),
				},
			};
			const registries = createCanvasRegistries({ plugins: [plugin] });
			expect(
				registries.objectMenu
					.getSections("capped")
					.map((section) => section.id),
			).toEqual(["style", "text"]);
			expect(
				registries.propertyPanel
					.getSections("capped")
					.find((section) => section.id === "text")
					?.items.at(-1),
			).toEqual({ type: "textVerticalBasis" });
		});

		it("throws when a definition declares stencils but no factory", () => {
			const brokenPlugin: CanvasPlugin = {
				id: "broken-plugin",
				objects: {
					widget: defineObject({
						...buildFakeDefinition("widget"),
						stencils: [
							{
								id: "widget",
								objectType: "widget",
								label: "Widget",
								icon: () => null,
							},
						],
					}),
				},
			};
			expect(() => createCanvasRegistries({ plugins: [brokenPlugin] })).toThrow(
				/"widget".*stencils.*factory/,
			);
		});

		it("throws when a plugin's object type collides with a built-in", () => {
			const rectPlugin: CanvasPlugin = {
				id: "rect-plugin",
				objects: { rect: buildFakeDefinition("rect") },
			};
			expect(() => createCanvasRegistries({ plugins: [rectPlugin] })).toThrow(
				/rect-plugin.*"rect"/,
			);
		});

		it("throws when a plugin's object type declares what only a built-in may", () => {
			const fakeDefinition = buildFakeDefinition("column");
			const columnPlugin: CanvasPlugin = {
				id: "stacks",
				objects: {
					column: {
						...fakeDefinition,
						features: { ...fakeDefinition.features, children: true },
					},
				},
			};
			expect(() => createCanvasRegistries({ plugins: [columnPlugin] })).toThrow(
				'ObjectDocDefinition "column": a plugin\'s type cannot declare features.children',
			);
		});

		it('throws when a plugin\'s object type declares geometry "none"', () => {
			const fakeDefinition = buildFakeDefinition("frame");
			const framePlugin: CanvasPlugin = {
				id: "frames",
				objects: {
					frame: {
						...fakeDefinition,
						features: { ...fakeDefinition.features, geometry: "none" },
					},
				},
			};
			expect(() => createCanvasRegistries({ plugins: [framePlugin] })).toThrow(
				'ObjectDocDefinition "frame": a plugin\'s type cannot declare geometry "none"',
			);
		});

		it("throws when a plugin's object type declares aspectLock without resize", () => {
			const fakeDefinition = buildFakeDefinition("tile");
			const tilePlugin: CanvasPlugin = {
				id: "tiles",
				objects: {
					tile: {
						...fakeDefinition,
						features: {
							...fakeDefinition.features,
							transform: { turnAndFlip: true, aspectLock: true },
						},
					},
				},
			};
			expect(() => createCanvasRegistries({ plugins: [tilePlugin] })).toThrow(
				'ObjectDocDefinition "tile": features.transform declares aspectLock without resize, but the aspect lock only governs a resize; declare resize: true with it, or drop aspectLock',
			);
		});

		it.each(["children", "childIds"])(
			'throws when a plugin\'s object type declares "%s" in extraKeys',
			(childFieldName) => {
				const stackPlugin: CanvasPlugin = {
					id: "stacks",
					objects: {
						column: {
							...buildFakeDefinition("column"),
							extraKeys: [childFieldName],
						},
					},
				};
				expect(() =>
					createCanvasRegistries({ plugins: [stackPlugin] }),
				).toThrow(
					`ObjectDocDefinition "column": a plugin's type cannot declare "${childFieldName}" in extraKeys, the name the core keeps child objects under`,
				);
			},
		);

		it("registers a plugin's commands after the built-in set", () => {
			const registries = createCanvasRegistries({
				plugins: [{ id: "cell-plugin", commands: [buildFakeCommand("cell")] }],
			});
			expect(registries.command.get("cell")).toBeDefined();
			expect(registries.command.getAll().at(-1)?.id).toBe("cell");
		});

		it("offers a keystroke to a plugin's command before the built-in sharing it", () => {
			const registries = createCanvasRegistries({
				plugins: [
					{
						id: "cell-plugin",
						commands: [
							{
								...buildFakeCommand("cell-up"),
								shortcuts: { default: [{ code: "ArrowUp" }] },
							},
						],
					},
				],
			});
			const matchedIds = registries.command
				.findAllByShortcut({
					code: "ArrowUp",
					key: "ArrowUp",
					ctrlKey: false,
					metaKey: false,
					shiftKey: false,
					altKey: false,
				} as KeyboardEvent)
				.map((command) => command.id);
			expect(matchedIds).toEqual(["cell-up", "move-up"]);
		});

		it("narrows the plugin's commands with the same config.commands list", () => {
			const registries = createCanvasRegistries({
				commands: ["undo", "cell"],
				plugins: [
					{
						id: "cell-plugin",
						commands: [buildFakeCommand("cell"), buildFakeCommand("row")],
					},
				],
			});
			expect(registries.command.getAll().map((command) => command.id)).toEqual([
				"undo",
				"cell",
			]);
		});

		it("throws when a plugin's command id collides with a built-in", () => {
			expect(() =>
				createCanvasRegistries({
					plugins: [
						{ id: "undo-plugin", commands: [buildFakeCommand("undo")] },
					],
				}),
			).toThrow(/"undo".*already registered/);
		});

		it("throws when two plugins declare the same command id", () => {
			expect(() =>
				createCanvasRegistries({
					plugins: [
						{ id: "plugin-a", commands: [buildFakeCommand("cell")] },
						{ id: "plugin-b", commands: [buildFakeCommand("cell")] },
					],
				}),
			).toThrow(/"cell".*already registered/);
		});

		it("throws when two plugins declare the same object type", () => {
			const pluginA: CanvasPlugin = {
				id: "plugin-a",
				objects: { star: buildFakeDefinition("star") },
			};
			const pluginB: CanvasPlugin = {
				id: "plugin-b",
				objects: { star: buildFakeDefinition("star") },
			};
			expect(() =>
				createCanvasRegistries({ plugins: [pluginA, pluginB] }),
			).toThrow(/plugin-b.*"star".*plugin-a/);
		});
	});

	describe("docDefinitions", () => {
		it("holds the built-ins the canvas maps, and no built-in the canvas leaves out", () => {
			const registries = createCanvasRegistries({
				objectTypes: ["rect", "group"],
			});

			expect([...registries.docDefinitions.keys()].sort()).toEqual([
				"group",
				"rect",
			]);
			expect(registries.docDefinitions.get("rect")).toBe(
				builtinObjectDocDefinitions.rect,
			);
		});

		it("adds the plugins' types, a plugin supplying a built-in the canvas leaves out", () => {
			const pluginRect = buildFakeDefinition("rect");
			const registries = createCanvasRegistries({
				objectTypes: ["group"],
				plugins: [{ id: "p", objects: { rect: pluginRect } }],
			});

			expect(registries.docDefinitions.get("rect")).toBe(pluginRect);
			expect(registries.docDefinitions.has("group")).toBe(true);
		});

		it("is resolved as the registries are built, so a plugin type the type table refuses throws then", () => {
			const bodyWithoutRegion = defineObject({
				...buildFakeDefinition("bodyless"),
				features: { type: "bodyless", geometry: "rect", text: "body" },
			});

			expect(() =>
				createCanvasRegistries({
					plugins: [{ id: "p", objects: { bodyless: bodyWithoutRegion } }],
				}),
			).toThrow('features.text "body" needs a textRegion');
		});

		it("leaves out a type only the document layer has, which the canvas would hold as opaque", () => {
			const registries = createCanvasRegistries();
			const docOnlyTypes = Object.keys(builtinObjectDocDefinitions).filter(
				(type) => !registries.objectMapper.hasType(type),
			);

			for (const type of docOnlyTypes) {
				expect(registries.docDefinitions.has(type)).toBe(false);
			}
			expect(registries.docDefinitions.size).toBe(
				Object.keys(builtinObjectDocDefinitions).length - docOnlyTypes.length,
			);
		});
	});

	describe("isolation", () => {
		it("returns an independent bundle each call", () => {
			const a = createCanvasRegistries();
			const b = createCanvasRegistries();
			expect(a).not.toBe(b);
			expect(a.command).not.toBe(b.command);
		});
	});
});
