import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import type { StyleIntent } from "../../../style/StyleIntent";

export type BuiltinItemKey =
	| "arrowHead"
	| "lineColor"
	| "lineStyle"
	| "backgroundColor"
	/** The background a `text: "label"` caption is painted on (`labelFill`). */
	| "labelBackgroundColor"
	| "borderColor"
	| "borderStyle"
	| "font"
	/** The Bold toggle, and the highlight and the link of the text; the last two show only while there is text to put them on. */
	| "textFormat"
	| "textAlignment"
	| "group"
	/** Opens a `canvas` object on a screen of its own (`openCanvas`). */
	| "openCanvas"
	| "openReference";

/**
 * Reflects one style edit in the current selection, from an ObjectMenu item or a
 * properties-sidebar row (both surfaces are handed the same callback). The write
 * mirror of `useSelectionStyle`, which reads the same selection.
 *
 * @param intent - What the edit means, paired with its value: one of the core
 *   kinds, typed (`{ kind: "fontSize", size: 24 }`), or a name the shape
 *   declared for itself, whose value stays the transport string
 *   (`{ kind: "headerHeight", value: "32" }`). A row holding a property name and
 *   a string from the DOM reads it with `toStyleIntent` first
 * @param commit - true records the change in history (blur / Enter / key release),
 *   false only previews it live
 * @param coalesceHistory - true merges this commit into the immediately preceding
 *   commit for the same intent kind and selection, so a burst (e.g. arrow-key
 *   repeat on a slider) becomes a single undo entry. Defaults to false, i.e. every
 *   commit gets its own entry
 */
export type StyleIntentUpdater = (
	intent: StyleIntent,
	commit: boolean,
	coalesceHistory?: boolean,
) => void;

/** What the host receives when an "open reference" button is pressed (the ObjectMenu's or the property sidebar's). */
export type OpenReferencePayload = {
	/** ID of the object whose `meta.reference` is being opened. */
	objectId: string;
	/**
	 * The `meta.reference` string as authored, guaranteed non-empty. The canvas
	 * neither resolves nor validates it; the host does.
	 */
	reference: string;
};

/**
 * Opens the reference of the selected object. Supplied by the host — the
 * ObjectMenu item and the property sidebar's button are offered only while one
 * is registered.
 *
 * @param payload - The selected object's ID and its raw `meta.reference`
 */
export type OpenReferenceHandler = (payload: OpenReferencePayload) => void;

/**
 * Contract for custom menu item components. Exposes only the slices of canvas
 * state that menu items need, not the whole controller state.
 */
export type ObjectMenuItemProps = {
	objects: Record<string, ObjectState>;
	/** What the canvas is pointed at: the objects picked, and the part picked below a single one of them (CanvasSelection). */
	selection: CanvasSelection;
	/** ID of the currently open menu section (`toggle:{sectionId}`). */
	openSectionId: string | null;
	onStyleIntent: StyleIntentUpdater;
};

export type BuiltinItem =
	| { type: Exclude<BuiltinItemKey, "borderStyle" | "textAlignment"> }
	| { type: "borderStyle"; radius?: boolean }
	| {
			type: "textAlignment";
			/**
			 * Whether the vertical row is offered. Omitted = offered. A single body
			 * or a caption whose box is measured from its own text has no slack to
			 * distribute, so every vertical value would draw the same thing.
			 */
			vertical?: boolean;
	  };

export type CustomItem = {
	type: "custom";
	id: string;
	component: React.ComponentType<ObjectMenuItemProps>;
	/**
	 * The picked part kinds (`selection.part.kind`) under which the item survives the
	 * narrowing a picked part applies (`ObjectPartKindDefinition.styleIntentKinds`).
	 * Omitted or empty = dropped under every such pick. Says nothing about the
	 * object selection with no part picked, where the item is drawn either way.
	 */
	pickedPartKinds?: readonly string[];
};

export type ObjectMenuItem = BuiltinItem | CustomItem;

export type ObjectMenuSection = {
	id: string;
	items: ObjectMenuItem[];
	/**
	 * Whether the section is offered for the selection at all, asked per selected
	 * type before the sections of several types are merged, so a section one of
	 * them turns down is not offered for the selection. Omitted = always offered.
	 */
	isShown?: (selection: ObjectMenuSelection) => boolean;
};

/**
 * What {@link ObjectMenuSection.isShown} is asked about: the slices of the
 * selection a section's visibility can turn on, which are the ones its items
 * read to decide the same thing for themselves.
 */
export type ObjectMenuSelection = Pick<
	ObjectMenuItemProps,
	"objects" | "selection"
>;
