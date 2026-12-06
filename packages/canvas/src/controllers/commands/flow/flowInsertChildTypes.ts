import { FigureFeatures } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { TextFeatures } from "@jiscribe/doc/model/objects/primitives/TextDoc";

import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";

/** The types a flow's "+" puts in, in the order its menu lists them. */
export const FLOW_INSERT_CHILD_TYPES = [
	TextFeatures.type,
	FigureFeatures.type,
] as const;

/** One of {@link FLOW_INSERT_CHILD_TYPES}. */
export type FlowInsertChildType = (typeof FLOW_INSERT_CHILD_TYPES)[number];

/** The id of the command putting each type in (InsertFlowChildCommands). */
export const FLOW_INSERT_COMMAND_IDS = {
	text: "insertFlowParagraph",
	figure: "insertFlowFigure",
} as const satisfies Record<FlowInsertChildType, string>;

/**
 * Whether this canvas can make a child of the type: a host restricting
 * `config.objectTypes` may leave either out (createCanvasRegistries).
 *
 * @param childType - The type asked about
 * @param registries - Where the type's factory is looked up
 */
export const isFlowInsertChildTypeRegistered = (
	childType: FlowInsertChildType,
	registries: Pick<ICanvasRegistries, "objectFactory">,
): boolean => registries.objectFactory.get(childType) !== undefined;

/**
 * Whether the "+" menu lists the type: the canvas registers both the type and the
 * command putting it in, which a host restricting `config.commands` may leave out
 * while keeping the type (initializeCommands).
 *
 * @param childType - The type asked about
 * @param registries - Where the type's factory and the command are looked up
 */
export const isFlowInsertChildTypeOffered = (
	childType: FlowInsertChildType,
	registries: Pick<ICanvasRegistries, "objectFactory" | "command">,
): boolean =>
	isFlowInsertChildTypeRegistered(childType, registries) &&
	registries.command.get(FLOW_INSERT_COMMAND_IDS[childType]) !== undefined;
