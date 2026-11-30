import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { autoSelectParentGroups } from "../../gestures/handlers/objects/utils/autoSelectParentGroups";
import { getGroupAncestors } from "../../gestures/handlers/objects/utils/getAncestors";
import { hasSelectedDescendants } from "../../gestures/handlers/objects/utils/hasSelectedDescendants";
import { isAdditiveSelectionMod } from "../../gestures/handlers/utils/isAdditiveSelectionMod";
import type { Mods } from "../../gestures/registry/ObjectBehaviorTypes";
import { getSelectedConnectorId } from "../readers/getSelectedConnectorId";

/**
 * Determines the new selection IDs based on hierarchical selection logic.
 * Extracted from DefaultClickEventHandler to be reused in drag handlers.
 *
 * A connector takes no part in the object hierarchy and is never selected
 * alongside a shape, so the decision — and the selection it returns — is built
 * from the shapes alone: an additive press on a shape while a connector is
 * selected replaces it rather than adding to it.
 *
 * The hierarchy stepped through is the groups alone (getGroupAncestors): a
 * flow's child is picked directly, the way an object at the root is, and a group
 * the flow stacks is stepped into as any group. Picking every child of a flow
 * never folds into the flow (autoSelectParentGroups folds groups only).
 *
 * @param objectState - The object that was clicked/dragged
 * @param canvasState - Current canvas controller state
 * @param mods - Keyboard modifiers; ctrl / meta / shift make the selection
 *   additive (see isAdditiveSelectionMod)
 * @returns New selection IDs array, or null if no change should be made
 */
export function determineClickSelection(
	objectState: ObjectState,
	canvasState: CanvasControllerState,
	mods: Mods,
): readonly string[] | null {
	const { id } = objectState;
	const isAdditive = isAdditiveSelectionMod(mods);
	const baseSelectedIds =
		getSelectedConnectorId(canvasState) === null
			? canvasState.selection.objectIds
			: [];
	const isCurrentlySelected = baseSelectedIds.includes(id);

	// Get ancestors of the clicked object
	const ancestors = getGroupAncestors(canvasState, id);
	const isGroupedItem = ancestors.length > 0;

	// Determine the new selection target and whether to select or deselect
	let newSelectionTargetId: string;
	let shouldSelectTarget = true;

	if (!isGroupedItem) {
		// ========== Non-grouped item selection logic ==========

		if (!isCurrentlySelected) {
			// Not selected: select it
			newSelectionTargetId = id;
		} else if (isAdditive) {
			// Already selected + additive modifier: deselect it
			newSelectionTargetId = id;
			shouldSelectTarget = false;
		} else {
			// Already selected without an additive modifier: no change
			return null;
		}
	} else {
		// ========== Grouped item selection logic ==========

		// Find if any ancestor is selected
		const selectedAncestorIdx = ancestors.findIndex((ancestorId) =>
			baseSelectedIds.includes(ancestorId),
		);
		const isAncestorSelected = selectedAncestorIdx >= 0;

		if (isAncestorSelected) {
			// --- Case 1: An ancestor is selected ---

			const selectedAncestorId = ancestors[selectedAncestorIdx];
			const isParentSelected = selectedAncestorIdx === ancestors.length - 1;

			if (isParentSelected) {
				// Immediate parent is selected
				if (!isCurrentlySelected) {
					if (!isAdditive) {
						// Select the clicked child
						newSelectionTargetId = id;
					} else {
						// Additive modifier: deselect the parent
						newSelectionTargetId = selectedAncestorId;
						shouldSelectTarget = false;
					}
				} else {
					// Child already selected: no change
					return null;
				}
			} else {
				// Ancestor (not immediate parent) is selected
				if (!isCurrentlySelected) {
					if (!isAdditive) {
						// Select next level down toward the clicked item
						newSelectionTargetId = ancestors[selectedAncestorIdx + 1];
					} else {
						// Additive modifier: deselect the selected ancestor
						newSelectionTargetId = selectedAncestorId;
						shouldSelectTarget = false;
					}
				} else {
					// Item already selected: no change
					return null;
				}
			}
		} else {
			// --- Case 2: No ancestor selected ---
			// Check for siblings and common ancestors

			// Check if any sibling is selected (same parent has selected children)
			// IMPORTANT: We need to check if:
			// 1. The clicked item is a direct child of this ancestor (parent.childIds.includes(id))
			// 2. AND this ancestor has other selected children
			const parentWithSelectedSibling = ancestors.find((ancestorId) => {
				const parent = canvasState.objects[ancestorId];
				if (!parent || parent.type !== "group") {
					return false;
				}
				const group = parent as GroupState;
				// Check if clicked item is direct child of this group
				const isDirectChild = group.childIds.includes(id);
				// Check if this group has other selected children
				const hasOtherSelectedChildren = group.childIds.some(
					(childId) => childId !== id && baseSelectedIds.includes(childId),
				);
				return isDirectChild && hasOtherSelectedChildren;
			});

			if (parentWithSelectedSibling) {
				// Sibling is selected in the same group
				if (!isCurrentlySelected) {
					// Select the clicked item (same level as sibling)
					newSelectionTargetId = id;
				} else if (isAdditive) {
					// Additive modifier + already selected: deselect
					newSelectionTargetId = id;
					shouldSelectTarget = false;
				} else {
					// Already selected: no change
					return null;
				}
			} else {
				// --- Case 3: Check for common ancestor with other selections ---

				if (baseSelectedIds.length > 0) {
					// Find common ancestor with other selected items.
					// Build the membership Set once here so the recursive
					// hasSelectedDescendants checks stay O(subtree) per ancestor.
					const selectedSet = new Set(baseSelectedIds);
					const reversedAncestors = [...ancestors].reverse();
					const commonAncestorIdx = reversedAncestors.findIndex(
						(ancestorId) => {
							const ancestor = canvasState.objects[ancestorId];
							if (!ancestor || ancestor.type !== "group") {
								return false;
							}
							const group = ancestor as GroupState;
							// Check if this ancestor contains any selected items (at any depth)
							return hasSelectedDescendants(
								canvasState,
								group.childIds,
								selectedSet,
							);
						},
					);

					if (commonAncestorIdx >= 0) {
						// Common ancestor found
						if (!isCurrentlySelected) {
							if (commonAncestorIdx === 0) {
								// Clicked item is direct child of common ancestor: select it
								newSelectionTargetId = id;
							} else {
								// Select the ancestor level to match other selections
								newSelectionTargetId = reversedAncestors[commonAncestorIdx - 1];
							}
						} else if (isAdditive) {
							// Additive modifier: deselect
							newSelectionTargetId = id;
							shouldSelectTarget = false;
						} else {
							// Already selected: no change
							return null;
						}
					} else {
						// No common ancestor: select topmost ancestor
						if (!isCurrentlySelected) {
							newSelectionTargetId = ancestors[0];
						} else if (isAdditive) {
							// Additive modifier: deselect
							newSelectionTargetId = id;
							shouldSelectTarget = false;
						} else {
							// Already selected: no change
							return null;
						}
					}
				} else {
					// No other selections: select topmost ancestor
					if (!isCurrentlySelected) {
						newSelectionTargetId = ancestors[0];
					} else if (isAdditive) {
						// Additive modifier: deselect
						newSelectionTargetId = id;
						shouldSelectTarget = false;
					} else {
						// Already selected: no change
						return null;
					}
				}
			}
		}
	}

	// ========== Update selectedIds based on determined target ==========

	let selectedIds: readonly string[];

	if (isAdditive) {
		// Additive mode: toggle or add
		if (shouldSelectTarget) {
			// Add to selection (if not already there)
			selectedIds = baseSelectedIds.includes(newSelectionTargetId)
				? baseSelectedIds
				: [...baseSelectedIds, newSelectionTargetId];
		} else {
			// Remove from selection
			selectedIds = baseSelectedIds.filter(
				(sid) => sid !== newSelectionTargetId,
			);
		}
	} else {
		// Normal mode: single selection
		selectedIds = shouldSelectTarget ? [newSelectionTargetId] : [];
	}

	// ========== Auto-select parent groups if all children are selected ==========
	selectedIds = autoSelectParentGroups(canvasState, selectedIds);

	return selectedIds;
}
