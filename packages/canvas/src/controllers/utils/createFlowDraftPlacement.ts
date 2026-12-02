import type { DraftPlacement } from "./graftTextEditDraft";
import type { FlowLayoutRegistries } from "./layoutStateFlows";
import { layoutStateFlows } from "./layoutStateFlows";
import { findEnclosingFlow } from "../../states/objects/primitives/flow/FlowState";

/**
 * The draft placement (graftTextEditDraft) that lays out the flow the edited
 * object sits in, at any depth, so what lies below it in the flow moves as the
 * draft grows and the flow's paper with it: what flowPlacementSettleStep writes
 * once the edit commits, by the same layoutStateFlows. It writes into the map it
 * is handed, which the graft has just made (DraftPlacement), so a keystroke copies
 * the document once, not twice.
 *
 * @param registries - The moves and the text measurement the layout reads
 * @returns A placement returning the map it is handed, written into where the flow moves something
 */
export const createFlowDraftPlacement =
	(registries: FlowLayoutRegistries): DraftPlacement =>
	(objects, editedId) => {
		const flow = findEnclosingFlow(objects[editedId], objects);
		return flow === undefined
			? objects
			: layoutStateFlows(objects, [flow.id], objects, registries, {
					writeInPlace: true,
				});
	};
