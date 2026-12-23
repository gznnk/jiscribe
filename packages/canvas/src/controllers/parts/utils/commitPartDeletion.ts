import { commitPartWrite } from "./commitPartWrite";
import type { PartWrite } from "./commitPartWrite";
import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Commits what a part kind's `delete` gave back as one command edit
 * (commitPartWrite), dropping the part pick. Shared by Delete over a picked
 * part and by a text edit committing its slot away (commitTextEditIfNeeded), so
 * the two leave the same state.
 *
 * @param state - The state the deletion was worked out against
 * @param deletion - The kind's accepted answer; its object replaces the one under the same id
 * @returns The state with the object written, the part pick dropped, `lastDuplicate` cleared, `commitVersion` advanced by one and the owner's ancestor groups re-bounded; `mode` is left as it stands
 */
export const commitPartDeletion = (
	state: CanvasControllerState,
	deletion: PartWrite,
): CanvasControllerState =>
	// Removing a part renumbers the ids of a positional kind (the vertices), so
	// the pick is dropped rather than left addressing whoever took the number
	// over (see ObjectPartSelection).
	commitPartWrite(state, deletion, null);
