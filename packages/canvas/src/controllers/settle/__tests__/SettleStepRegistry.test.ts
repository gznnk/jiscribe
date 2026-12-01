import { describe, expect, it } from "vitest";

import { BUILTIN_OBJECT_DEFINITIONS } from "../../registries/applyObjectDefinition";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { groupStructureSettleStep } from "../../utils/dropEmptyOrSingleGroups";
import { connectorVerticesSettleStep } from "../../utils/reconcileConnectorVertices";
import type { SettleKind } from "../settleKinds";
import {
	SettleStepRegistry,
	createSettleStepRegistry,
} from "../SettleStepRegistry";
import type { SettleStep } from "../SettleStepTypes";
import { contentSizeSettleStep } from "../steps/contentSizeSettleStep";
import { selectionSettleStep } from "../steps/selectionSettleStep";

const stepOf = (kind: SettleKind): SettleStep => ({
	kind,
	settle: (state) => state,
});

describe("SettleStepRegistry", () => {
	it("lists the steps of a kind in registration order, apart from the other kinds'", () => {
		const firstFrameStep = stepOf("frame");
		const viewStep = stepOf("view");
		const secondFrameStep = stepOf("frame");
		const registry = new SettleStepRegistry().registerAll([
			firstFrameStep,
			viewStep,
			secondFrameStep,
		]);

		expect(registry.stepsOf("frame")).toEqual([
			firstFrameStep,
			secondFrameStep,
		]);
		expect(registry.stepsOf("view")).toEqual([viewStep]);
		expect(registry.stepsOf("structure")).toEqual([]);
	});

	it("refuses a step of a kind core does not know", () => {
		const registry = new SettleStepRegistry();
		const step = { kind: "layout", settle: stepOf("view").settle };

		expect(() => registry.register(step as unknown as SettleStep)).toThrow(
			'unknown settle kind "layout"',
		);
		expect(registry.stepsOf("view")).toEqual([]);
	});

	it("starts with core's content and selection steps", () => {
		const registry = createSettleStepRegistry();

		expect(registry.stepsOf("content")).toEqual([contentSizeSettleStep]);
		expect(registry.stepsOf("view")).toEqual([selectionSettleStep]);
		expect(registry.stepsOf("dependents")).toEqual([]);
	});
});

describe("ObjectTypeDefinition.settleSteps", () => {
	it("registers the built-in connector's vertex step as a dependents step", () => {
		const registries = createCanvasRegistries();

		expect(registries.settleStep.stepsOf("dependents")).toEqual([
			connectorVerticesSettleStep,
		]);
	});

	it("registers nothing for the connector on a canvas without it", () => {
		const registries = createCanvasRegistries({ objectTypes: ["rect"] });

		expect(registries.settleStep.stepsOf("dependents")).toEqual([]);
	});

	it("registers the built-in group's clean-up as a structure step", () => {
		const registries = createCanvasRegistries();

		expect(registries.settleStep.stepsOf("structure")).toEqual([
			groupStructureSettleStep,
		]);
	});

	it("registers a plugin type's steps after core's, by kind", () => {
		const pluginStructureStep = stepOf("structure");
		const pluginViewStep = stepOf("view");
		const registries = createCanvasRegistries({
			objectTypes: ["rect"],
			plugins: [
				{
					id: "settling-plugin",
					objects: {
						// Any definition will do; only its settleSteps are read here.
						"settling-shape": {
							...BUILTIN_OBJECT_DEFINITIONS.rect,
							settleSteps: [pluginStructureStep, pluginViewStep],
						},
					},
				},
			],
		});

		expect(registries.settleStep.stepsOf("structure")).toEqual([
			pluginStructureStep,
		]);
		expect(registries.settleStep.stepsOf("view")).toEqual([
			selectionSettleStep,
			pluginViewStep,
		]);
	});

	it("refuses a type whose step names an unknown kind when the canvas is built", () => {
		expect(() =>
			createCanvasRegistries({
				objectTypes: ["rect"],
				plugins: [
					{
						id: "settling-plugin",
						objects: {
							"settling-shape": {
								...BUILTIN_OBJECT_DEFINITIONS.rect,
								settleSteps: [
									{
										kind: "layout",
										settle: stepOf("view").settle,
									} as unknown as SettleStep,
								],
							},
						},
					},
				],
			}),
		).toThrow('unknown settle kind "layout"');
	});
});
