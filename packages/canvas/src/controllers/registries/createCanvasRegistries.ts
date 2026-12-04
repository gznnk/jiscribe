import { builtinObjectDocDefinitions } from "@jiscribe/doc/definitions/builtin/builtinObjectDocDefinitions";
import { checkPluginObjectDefinition } from "@jiscribe/doc/definitions/checkPluginObjectDefinition";
import { checkTransformFeature } from "@jiscribe/doc/definitions/checkTransformFeature";
import { resolveDocDefinitions } from "@jiscribe/doc/definitions/resolveDocDefinitions";
import { createObjectFactoryRegistry } from "@jiscribe/doc/registries/ObjectFactoryRegistry";
import { createObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectShapeStyleDefaultsRegistry";
import { createObjectTextStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectTextStyleDefaultsRegistry";

import {
	BUILTIN_OBJECT_DEFINITIONS,
	applyObjectDefinition,
} from "./applyObjectDefinition";
import type { CanvasCapabilities, CanvasRegistries } from "./CanvasRegistries";
import { initializeCommands } from "./initializeCommands";
import { initializeGestureHandlerRegistry } from "./initializeGestureHandlerRegistry";
import { createObjectAnchorRegionRegistry } from "../../rendering/objects/registry/ObjectAnchorRegionRegistry";
import { createObjectComponentRegistry } from "../../rendering/objects/registry/ObjectComponentRegistry";
import { createObjectConnectionAnchorsRegistry } from "../../rendering/objects/registry/ObjectConnectionAnchorsRegistry";
import { createObjectExtraConnectPointsRegistry } from "../../rendering/objects/registry/ObjectExtraConnectPointsRegistry";
import { createObjectGeometryKeyRegistry } from "../../rendering/objects/registry/ObjectGeometryKeyRegistry";
import { createObjectLabelBackdropRegistry } from "../../rendering/objects/registry/ObjectLabelBackdropRegistry";
import { createObjectOutlineRegistry } from "../../rendering/objects/registry/ObjectOutlineRegistry";
import { createObjectPartKindRegistry } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import { createObjectSvgDefsRegistry } from "../../rendering/objects/registry/ObjectSvgDefsRegistry";
import { createObjectTextMeasurerRegistry } from "../../rendering/objects/registry/ObjectTextMeasurerRegistry";
import { createObjectVisualBoundsRegistry } from "../../rendering/objects/registry/ObjectVisualBoundsRegistry";
import { createObjectAutoHeightRegistry } from "../../states/registry/ObjectAutoHeightRegistry";
import { createObjectContentResizerRegistry } from "../../states/registry/ObjectContentResizerRegistry";
import { createObjectLayoutContainerRegistry } from "../../states/registry/ObjectLayoutContainerRegistry";
import { createObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import { createObjectStateValidatorRegistry } from "../../states/registry/ObjectStateValidatorRegistry";
import { createCommandRegistry } from "../commands/CommandRegistry";
import { createGestureHandlerRegistry } from "../gestures/registry/GestureHandlerRegistry";
import { createObjectBehaviorRegistry } from "../gestures/registry/ObjectBehaviorRegistry";
import { createSettleStepRegistry } from "../settle/SettleStepRegistry";
import { createObjectStyleRegistry } from "../style/tables/ObjectStyleRegistry";
import { createObjectTransformHandlesRegistry } from "../ui/controls/ObjectTransformHandlesRegistry";
import { createSelectionControlRegistry } from "../ui/controls/SelectionControlRegistry";
import { createObjectTextEditLineBreaksRegistry } from "../ui/editors/ObjectTextEditLineBreaksRegistry";
import { createObjectTextEditOverflowRegistry } from "../ui/editors/ObjectTextEditOverflowRegistry";
import { createObjectMenuRegistry } from "../ui/menu/ObjectMenu/ObjectMenuRegistry";
import { createPropertyPanelRegistry } from "../ui/menu/PropertyPanel/PropertyPanelRegistry";
import { createStencilRegistry } from "../ui/objects/StencilRegistry";

/**
 * Builds a fresh, fully independent bundle of UI registries for one `<Canvas>`.
 *
 * Wiring order:
 *   1. instantiate the empty registries,
 *   2. register the object-type-independent sets (the gesture handlers) — always all,
 *   3. apply the configured object types (default: every type),
 *   4. register the built-in commands followed by the plugins' own, optionally
 *      restricted by `config.commands`,
 *   5. apply `config.plugins` in declared order. A plugin object type or command
 *      id that collides with a built-in or an earlier plugin throws (see
 *      `CanvasPlugin`), and so does a plugin object type declaring what only a
 *      built-in may (`checkPluginObjectDefinition`) or declaring an aspect lock
 *      without a resize (`checkTransformFeature`),
 *   6. resolve the document type table (`docDefinitions`) from the built-ins
 *      applied and the plugins, which throws as `resolveDocDefinitions` does.
 *
 * Passing no `config` reproduces the full set.
 */
export const createCanvasRegistries = (
	config?: CanvasCapabilities,
): CanvasRegistries => {
	const registries: CanvasRegistries = {
		objectMapper: createObjectMapperRegistry(),
		objectStateValidator: createObjectStateValidatorRegistry(),
		objectContentResizer: createObjectContentResizerRegistry(),
		objectAutoHeight: createObjectAutoHeightRegistry(),
		objectLayoutContainer: createObjectLayoutContainerRegistry(),
		docDefinitions: new Map(),
		objectComponent: createObjectComponentRegistry(),
		objectSvgDefs: createObjectSvgDefsRegistry(),
		objectLabelBackdrop: createObjectLabelBackdropRegistry(),
		objectVisualBounds: createObjectVisualBoundsRegistry(),
		objectOutline: createObjectOutlineRegistry(),
		objectAnchorRegion: createObjectAnchorRegionRegistry(),
		objectExtraConnectPoints: createObjectExtraConnectPointsRegistry(),
		objectConnectionAnchors: createObjectConnectionAnchorsRegistry(),
		objectGeometryKey: createObjectGeometryKeyRegistry(),
		objectTextMeasurer: createObjectTextMeasurerRegistry(),
		objectTextEditOverflow: createObjectTextEditOverflowRegistry(),
		objectTextEditLineBreaks: createObjectTextEditLineBreaksRegistry(),
		objectBehavior: createObjectBehaviorRegistry(),
		selectionControl: createSelectionControlRegistry(),
		objectPartKind: createObjectPartKindRegistry(),
		objectTransformHandles: createObjectTransformHandlesRegistry(),
		gestureHandler: createGestureHandlerRegistry(),
		objectStyle: createObjectStyleRegistry(),
		objectTextStyleDefaults: createObjectTextStyleDefaultsRegistry(),
		objectShapeStyleDefaults: createObjectShapeStyleDefaultsRegistry(),
		settleStep: createSettleStepRegistry(),
		command: createCommandRegistry(),
		objectFactory: createObjectFactoryRegistry(),
		stencil: createStencilRegistry(),
		objectMenu: createObjectMenuRegistry(),
		propertyPanel: createPropertyPanelRegistry(),
	};

	initializeGestureHandlerRegistry(registries);

	// Tracks which object types are already claimed and by whom, so a plugin
	// colliding with a built-in or an earlier plugin throws instead of
	// silently overwriting the earlier registration.
	const typeOrigins = new Map<string, string>();

	const objectTypes =
		config?.objectTypes ?? Object.keys(BUILTIN_OBJECT_DEFINITIONS);
	for (const type of objectTypes) {
		const definition = BUILTIN_OBJECT_DEFINITIONS[type];
		if (definition) {
			applyObjectDefinition(registries, type, definition);
			typeOrigins.set(type, "a built-in object type");
		}
	}
	// The built-ins this canvas maps and nothing else: a built-in it leaves out may
	// be supplied by a plugin, and listing it as well would be a duplicate type.
	const presetDefinitions = Object.fromEntries(
		Object.entries(builtinObjectDocDefinitions).filter(([type]) =>
			typeOrigins.has(type),
		),
	);

	initializeCommands(registries, config?.commands, config?.plugins);

	for (const plugin of config?.plugins ?? []) {
		for (const [type, definition] of Object.entries(plugin.objects ?? {})) {
			if (!definition) {
				continue;
			}
			const existingOrigin = typeOrigins.get(type);
			if (existingOrigin !== undefined) {
				throw new Error(
					`createCanvasRegistries: plugin "${plugin.id}" object type "${type}" conflicts with ${existingOrigin}`,
				);
			}
			checkPluginObjectDefinition(type, definition);
			checkTransformFeature(type, definition);
			applyObjectDefinition(registries, type, definition);
			typeOrigins.set(type, `plugin "${plugin.id}"`);
		}
	}
	registries.docDefinitions = resolveDocDefinitions({
		presetDefinitions,
		plugins: config?.plugins,
	});

	return registries;
};

/**
 * The full default bundle (every object type and command).
 *
 * Exposed as a stable module-level identity so a config-less `<Canvas>` can
 * reuse it via `useMemo` without rebuilding the bundle on every render.
 */
export const defaultCanvasRegistries = createCanvasRegistries();

/**
 * Test helper: a fresh, fully-populated bundle isolated from the singletons and
 * from other tests. Thin wrapper over `createCanvasRegistries()`.
 */
export const createTestRegistries = (): CanvasRegistries =>
	createCanvasRegistries();
