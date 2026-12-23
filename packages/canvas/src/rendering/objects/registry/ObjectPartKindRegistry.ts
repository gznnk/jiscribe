import type { OwnedEndpointRef, ObjectType } from "@jiscribe/doc";
import type { Rect, TransformedFrame } from "@jiscribe/geometry";

import type {
	ObjectPartClipboardContent,
	ObjectPartPasteContent,
	ObjectPartPick,
} from "./ObjectPartClipboardTypes";
import type { ObjectPartRange } from "../../../controllers/selection/CanvasSelection";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { readTransformedFrame } from "../../../states/objects/utils/readTransformedFrame";

/**
 * What a part's place on the canvas may be worked out against beyond its own
 * object (ObjectPartKindDefinition.place).
 */
export type ObjectPartPlacementContext = {
	/** Every object of the canvas as drawn, by id: the map the owner itself was read from. */
	objects: Readonly<Record<string, ObjectState>>;
};

/**
 * The transform that carries a placed part's box (ObjectPartPlacement.region)
 * to world coordinates: center, flips and rotation in degrees, applied the way
 * an object's own TransformedFrame is.
 */
export type ObjectPartPlacementTransform = Readonly<
	Pick<TransformedFrame, "cx" | "cy" | "scaleX" | "scaleY" | "rotation">
>;

/** The transform of a part whose box is in world coordinates already. */
export const IDENTITY_PART_PLACEMENT_TRANSFORM: ObjectPartPlacementTransform =
	Object.freeze({
		cx: 0,
		cy: 0,
		scaleX: 1,
		scaleY: 1,
		rotation: 0,
	});

/** Where a part sits on the canvas: its box, and the transform that box is drawn under. */
export type ObjectPartPlacement = {
	/** The part's box in the coordinates `transform` carries to world coordinates. */
	region: Rect;
	/** The owner's own transform for a part of a box-holding owner; the identity for a box already in world coordinates. */
	transform: ObjectPartPlacementTransform;
};

/**
 * What an object type tells core about one namespace of its sub-parts — the
 * vertices of a polyline, the cells of a table. Core knows nothing of what an
 * id means: it carries the id around and hands it back to the type through this
 * definition. A type declares these through `ObjectTypeDefinition.partKinds`, one
 * entry per `kind`; a type with `features.text` is given the `"textSlot"` kind
 * on top of what it declares (applyObjectDefinition).
 */
export type ObjectPartKindDefinition<TState extends ObjectState = ObjectState> =
	{
		/**
		 * The part-id namespace this entry answers for: "textSlot", "vertex",
		 * "cell". An identifier, which `register` enforces.
		 */
		kind: string;

		/**
		 * Whether `partId` still names a part of `object` — the staleness check core
		 * runs before acting on a selection the object may have outgrown (a vertex
		 * index left over from an undo, a removed row).
		 */
		has: (object: TState, partId: string) => boolean;

		/**
		 * The part's box inside its owner's own box, in the owner's local
		 * coordinates (origin at its center, before its transform), worked out
		 * from the owner alone; null for a part that occupies no area. Asked by the
		 * drawing side (calcTextRegion) and, through resolvePlacement, by every
		 * reader of where a part sits on the canvas, which carries it by the
		 * owner's transform. For a type with a box of its own (a frame, turned or
		 * not) only: a kind of a type without one declares `place`, and one declaring
		 * `region` alone throws whenever such an owner's part is placed
		 * (resolvePlacement). Omitted, with no `place` either = the kind is never
		 * outlined (collectOutlinedPartRegions).
		 */
		region?: (object: TState, partId: string) => Rect | null;

		/**
		 * The box of every part of this kind the object holds, in one call: part id
		 * → box, in the same coordinates as `region`. Asked by the drawing side
		 * (calcTextSlotRegions), and a `"textSlot"` kind declaring no `region`
		 * answers each slot's `region` from it (placeTextSlotRegions). For a kind
		 * whose one part cannot be placed without laying out the rest (a table's
		 * cells). A kind declaring both answers the same boxes from each; omitted =
		 * the boxes are asked of `region` one part at a time.
		 */
		regions?: (object: TState) => Readonly<Record<string, Rect>>;

		/**
		 * Where the part sits on the canvas, for a kind whose parts are not laid out
		 * inside a box of the owner's own — a connector's label, placed along the
		 * path routed between the objects its ends sit on. Asked only through
		 * resolvePlacement, by the readers that hold the objects: the part outline,
		 * the editor's placement, the object menu's position and the reveal of a
		 * picked part. Null = the part has no place right now (a connector whose
		 * path does not resolve). Omitted = the place is `region` carried by the
		 * owner's transform, which a type with no box of its own cannot give, so
		 * such a type's kind with a box declares this (resolvePlacement throws
		 * otherwise). Not for a type with a box of its own: its text is drawn in
		 * `region` (calcTextRegion), which a `"textSlot"` kind of such a type always
		 * has (placeTextSlotRegions), while these readers would follow `place`, and
		 * the two would part wherever they answer different boxes.
		 */
		place?: (
			object: TState,
			partId: string,
			context: ObjectPartPlacementContext,
		) => ObjectPartPlacement | null;

		/**
		 * Every part id the object currently holds, in the order Tab walks them.
		 * Omitted = the kind cannot be cycled through.
		 */
		list?: (object: TState) => readonly string[];

		/**
		 * Grows the object by parts after the last one `list` names — a table
		 * appending a row — so that Tab in the open text editor, leaving the last
		 * slot, steps onto a new one instead of wrapping to the first
		 * (STEP_TEXT_EDIT). Asked of the `"textSlot"` kind alone, and only there:
		 * Shift+Tab and Tab outside the editor always wrap.
		 *
		 * The `object` returned must keep every part it held under the same id, and
		 * its `list` must name at least one part after the old last one — the
		 * parts it added. The step lands on `landingPartId`, which must be one of
		 * those (for a row whose first cell is not the one to type in), or on the
		 * first of them when it is omitted; anything else throws. The
		 * object goes through the type's content resizer and re-routes the
		 * connectors attached to it like any structural edit, and joins the commit
		 * of the edited slot in one undo step. Null declines, and the step wraps as
		 * if this were omitted. Omitted = the kind never grows past its last part.
		 */
		extend?: (object: TState) => {
			object: TState;
			landingPartId?: string;
		} | null;

		/**
		 * The parts a range from `anchorPartId` to `focusPartId` covers, for a kind
		 * whose parts are not laid out in one line — a table's cells, where the run is
		 * the rectangle the two corners span rather than the slice of `list` between
		 * them. Omitted = the linear default (collectPartIdsBetween over `list`),
		 * which is what a sequence of vertices or of tracks wants.
		 *
		 * Every returned id must be a part the object currently holds, given in the
		 * type's own order — the order the writes and reads that follow walk them in.
		 * An empty list is not an answer: a range covers at least the focus, which is
		 * what an undecidable anchor collapses to.
		 */
		range?: (
			object: TState,
			anchorPartId: string,
			focusPartId: string,
		) => readonly string[];

		/**
		 * Whether several parts of this kind can be picked at once, apart from one
		 * another: true lets a Ctrl / Meta-click on a part of the picked kind add it
		 * to the pick or take it out (togglePartByClick). Omitted or false = a pick
		 * of this kind is one part or one Shift range (the vertices), and a
		 * Ctrl / Meta-click toggles the object as a whole instead.
		 */
		multiPick?: boolean;

		/**
		 * Removes the named parts and returns the changed `object`, or null to refuse
		 * this one deletion while keeping the state as it stands (a polyline already
		 * at its vertex floor). Every id is guaranteed to have passed `has`.
		 *
		 * `connectPointRemap` is for a deletion that renumbers or removes connect
		 * points (an ER entity's per-column points): keyed by the connect point id an
		 * end names before the deletion, valued by the anchor it names after it, the
		 * same map as an AI tool's `connectPointRemap`. Core rewrites every connector
		 * end owned by the object whose `connectPoint` id is a key
		 * (remapConnectorEnds), in the same undo step; ends on other anchor
		 * kinds and ids absent from it are left alone. Omitted = no connect point
		 * moved.
		 *
		 * A `"textSlot"` kind is also asked by a text edit whose commit takes the
		 * slot away (`has` true before it, false after: a connector's label
		 * emptied), with the object as it stood before the commit; its answer is
		 * applied as Delete applies it, and a refusal keeps the written text
		 * (commitTextEditIfNeeded).
		 *
		 * Omitted entirely means Delete is not about this kind of part: with one of
		 * them picked, the key keeps meaning what it means for the object as a whole.
		 * A kind that wants the key held over a picked part, and nothing removed,
		 * declares a deletion that always refuses (`() => null`).
		 */
		delete?: (
			object: TState,
			partIds: readonly string[],
		) => {
			object: TState;
			connectPointRemap?: Readonly<Record<string, OwnedEndpointRef["anchor"]>>;
		} | null;

		/**
		 * What Copy and Cut put on the clipboard while parts of this kind are
		 * picked: `text` for the OS clipboard, `html` beside it for spreadsheets,
		 * and `data` for a paste back into the same type
		 * (ObjectPartClipboardContent). Cut then empties the same parts
		 * through `delete`, keeping the pick when `list` names the same parts after
		 * it as before, and dropping it otherwise, as Delete does; a kind declaring
		 * no `delete` is copied alone. Null refuses: Copy and Cut do nothing, and
		 * the clipboard keeps what it held. Omitted = Copy and Cut over a pick of
		 * this kind act on the object as a whole.
		 */
		copy?: (
			object: TState,
			pick: ObjectPartPick,
		) => ObjectPartClipboardContent | null;

		/**
		 * Writes pasted content into the object at the pick, and returns the
		 * changed object with the ranges to pick afterwards. Asked when the
		 * clipboard holds no objects of this canvas, and holds either what a
		 * `copy` from the same type wrote (`data` handed back) or text from
		 * elsewhere that is not empty (`text`, with `html` when the clipboard
		 * carries text/html; ObjectPartPasteContent).
		 *
		 * Every id in `pickedRanges` must name a part the returned object holds;
		 * one it does not is dropped from the pick by the reducer
		 * (reconcileSelection). `pickedRanges` omitted = the pick stays as it was; an empty list
		 * drops the pick, the object staying selected. The object
		 * goes through the type's content resizer and re-routes the connectors
		 * attached to it as a part deletion does, in one undo step. Null refuses:
		 * nothing changes. Omitted = Paste over a pick of this kind pastes the
		 * clipboard's objects as it does with nothing picked.
		 */
		paste?: (
			object: TState,
			pick: ObjectPartPick,
			content: ObjectPartPasteContent,
		) => {
			object: TState;
			pickedRanges?: readonly ObjectPartRange[];
		} | null;

		/**
		 * The style intent kinds a pick of this kind receives, core kinds
		 * (CoreStyleIntentKind) and a type's own alike. Declared, the ObjectMenu and
		 * the properties sidebar narrow to the controls raising nothing outside it
		 * while one is picked (readPickedPartStyleIntentKinds); omitted = a pick of this
		 * kind leaves the object the subject of every control (the vertices).
		 */
		styleIntentKinds?: ReadonlySet<string>;

		/**
		 * Maps part ids of this kind to the ids of the text slots they contain — a
		 * table row to its cells — which is where the text entries write and read
		 * under a pick of this kind (resolveTextSlotIds). Handed the ids the pick
		 * covers, ranges already expanded (collectObjectPartIds); an id it returns
		 * that `object.text` does not hold is dropped by the caller. Omitted = a pick
		 * of this kind reaches every text slot of the object.
		 */
		textSlotIds?: (
			object: TState,
			partIds: readonly string[],
		) => readonly string[];
	};

/**
 * The part-id namespace of the text slots a text-holding type holds — several
 * for `features.text === "slots"`, the one `body` otherwise — with part ids
 * spelled as the slot keys of the object's `text`.
 * The kind half of the `data-part` its slot elements carry, which `textSlotPart`
 * builds.
 */
export const TEXT_SLOT_PART_KIND = "textSlot";

/**
 * The part-id namespace of the vertices a poly-geometry type stores in `points`,
 * with part ids spelled as the decimal index into it. The kind half of the
 * `data-part` its vertex handles carry, which `vertexPart` builds.
 */
export const VERTEX_PART_KIND = "vertex";

/** A kind as an identifier: a letter, then letters, digits, `_` or `-`. */
const KIND_IDENTIFIER = /^[A-Za-z][\w-]*$/;

/**
 * Per-type registry of sub-part definitions, keyed by `(type, kind)`.
 * Types that register nothing have no sub-parts: nothing of theirs can be
 * selected one level below the object (reconcileSelection), and
 * deletion falls through to the object as a whole.
 */
export class ObjectPartKindRegistry {
	private readonly entries = new Map<
		ObjectType,
		Map<string, ObjectPartKindDefinition>
	>();

	/**
	 * Replaces everything registered for `type`.
	 *
	 * @param type - The object type these parts belong to
	 * @param parts - One entry per `kind`; a repeated kind throws, since the
	 *   second would silently shadow the first, and so does a kind that is no
	 *   identifier (a letter, then letters, digits, `_` or `-`)
	 */
	register<TState extends ObjectState>(
		type: ObjectType,
		parts: ObjectPartKindDefinition<TState>[],
	): void {
		const byKind = new Map<string, ObjectPartKindDefinition>();
		for (const part of parts) {
			if (!KIND_IDENTIFIER.test(part.kind)) {
				throw new Error(
					`Object part kind "${part.kind}" is no identifier: a letter, then letters, digits, "_" or "-"`,
				);
			}
			if (byKind.has(part.kind)) {
				throw new Error(`Duplicate object part kind "${part.kind}"`);
			}
			byKind.set(part.kind, part as unknown as ObjectPartKindDefinition);
		}
		this.entries.set(type, byKind);
	}

	/**
	 * @param type - The object type to look under
	 * @param kind - The part-id namespace, as the definition spelled it
	 * @returns The definition, or undefined when the type declares no such kind
	 */
	get(type: ObjectType, kind: string): ObjectPartKindDefinition | undefined {
		return this.entries.get(type)?.get(kind);
	}

	/**
	 * Where one part of `owner` sits on the canvas: the kind's own `place` when it
	 * declares one, otherwise its `region` carried by the owner's transform.
	 *
	 * @param owner - The object the part belongs to; its type is the one looked under
	 * @param kind - The part-id namespace, as the definition spelled it
	 * @param partId - The part's id within the owner, as the selection spells it
	 * @param objects - Every object of the canvas as drawn, the map `owner` was read from; handed to `place`
	 * @param ownerTransform - `owner` already read by readTransformedFrame, for a caller placing several
	 *   parts of one owner or keeping the transform's identity across renders; omitted or null = read
	 *   here, a fresh copy per call for a type without `turnAndFlip`. Not consulted by `place`
	 * @returns The kind's `place` answer as it stands; otherwise, for a kind declaring `region`, that box with `ownerTransform` as the transform when given, else the owner's frame (readTransformedFrame: unturned for a type without `turnAndFlip`) (null where `region` answers null); null for a kind declaring neither, and for a type or a kind nobody registered
	 * @throws When the kind declares `region` alone and the owner has no box to carry it by: such a kind has to declare `place`
	 */
	resolvePlacement(
		owner: ObjectState,
		kind: string,
		partId: string,
		objects: Readonly<Record<string, ObjectState>>,
		ownerTransform?: ObjectPartPlacementTransform | null,
	): ObjectPartPlacement | null {
		const partKind = this.get(owner.type, kind);
		if (partKind === undefined) {
			return null;
		}
		if (partKind.place !== undefined) {
			return partKind.place(owner, partId, { objects });
		}
		if (partKind.region === undefined) {
			return null;
		}
		// The region is asked of the owner itself; only the transform is read as a frame.
		const transform = ownerTransform ?? readTransformedFrame(owner);
		if (transform === null) {
			throw new Error(
				`The "${kind}" part kind of type "${owner.type}" declares region alone, which answers a box inside the owner's own, and "${owner.type}" has no box; declare place to put its parts on the canvas`,
			);
		}
		const region = partKind.region(owner, partId);
		return region === null ? null : { region, transform };
	}

	clear(): void {
		this.entries.clear();
	}
}

export const createObjectPartKindRegistry = (): ObjectPartKindRegistry =>
	new ObjectPartKindRegistry();
