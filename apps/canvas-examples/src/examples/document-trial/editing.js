/* eslint-disable */
import { InputRule, inputRules } from "prosemirror-inputrules";
import { Plugin, Selection, TextSelection } from "prosemirror-state";
import {
	chainCommands,
	deleteSelection,
	exitCode,
	newlineInCode,
	splitBlockAs,
	toggleMark,
} from "prosemirror-commands";
import { closeHistory, redo, undo } from "prosemirror-history";
import { isListKind, kindOf, schema } from "./schema.js";
/** Marks a change as an entry of the history of its own (see dispatchTransaction for the closing after it). */
export const alone = (tr) => closeHistory(tr).setMeta("alone", true);
export const newId = () => "p-" + Math.random().toString(36).slice(2, 10);
const { paragraph, codeBlock: code, hardBreak } = schema.nodes;
/** Gives every block an id of its own; of two blocks with one id the later one gets a new one. */
export const idsPlugin = new Plugin({
	appendTransaction: (trs, _, state) => {
		if (!trs.some((tr) => tr.docChanged)) return null;
		const seen = new Set();
		let tr = null;
		state.doc.forEach((node, pos) => {
			if (node.attrs.id === null || seen.has(node.attrs.id)) {
				const id = newId();
				seen.add(id);
				tr = (tr ?? state.tr).setNodeAttribute(pos, "id", id);
			} else seen.add(node.attrs.id);
		});
		return tr;
	},
});
export const setKind =
	(kind, listLevel = 0) =>
	(state, dispatch) => {
		const { from, to } = state.selection;
		const tr = state.tr;
		state.doc.nodesBetween(from, to, (node, pos) => {
			if (!node.isTextblock) return node.type.name === "doc";
			const attrs = { id: node.attrs.id, meta: node.attrs.meta };
			const at = tr.mapping.map(pos);
			if (kind === "code")
				tr.setBlockType(at, tr.mapping.map(pos + node.nodeSize), code, attrs);
			else
				tr.setBlockType(at, tr.mapping.map(pos + node.nodeSize), paragraph, {
					...attrs,
					kind,
					listLevel: isListKind(kind)
						? isListKind(kindOf(node))
							? node.attrs.listLevel
							: listLevel
						: 0,
				});
			return false;
		});
		if (!tr.docChanged) return false;
		dispatch?.(tr.scrollIntoView());
		return true;
	};
const atStart = (state) =>
	state.selection.empty && state.selection.$from.parentOffset === 0;
const patchAttrs = (state, dispatch, attrs) => {
	const { $from } = state.selection;
	dispatch?.(
		state.tr.setNodeMarkup($from.before(), null, {
			...$from.parent.attrs,
			...attrs,
		}),
	);
	return true;
};
const enter = (state, dispatch) => {
	const { $from, empty } = state.selection;
	const node = $from.parent;
	if (node.type !== paragraph) return false;
	const { kind, listLevel } = node.attrs;
	if (empty && node.content.size === 0 && kind !== "body")
		return isListKind(kind) && listLevel > 0
			? patchAttrs(state, dispatch, { listLevel: listLevel - 1 })
			: patchAttrs(state, dispatch, { kind: "body", listLevel: 0 });
	const isHeading = kind === "title" || kind.startsWith("heading");
	if (empty && $from.parentOffset === 0 && node.content.size > 0) {
		dispatch?.(
			state.tr
				.insert(
					$from.before(),
					paragraph.create(
						isHeading ? { id: newId() } : { kind, listLevel, id: newId() },
					),
				)
				.scrollIntoView(),
		);
		return true;
	}
	if (
		isHeading &&
		state.selection.$to.parentOffset === state.selection.$to.parent.content.size
	) {
		const tr = state.tr.deleteSelection();
		const pos = tr.selection.$from;
		tr.insert(pos.after(), paragraph.create({ id: newId() }));
		tr.setSelection(TextSelection.create(tr.doc, pos.after() + 1));
		dispatch?.(tr.scrollIntoView());
		return true;
	}
	return splitBlockAs((parent) => ({
		type: parent.type,
		attrs: { ...parent.attrs, id: null, meta: null },
	}))(state, dispatch);
};
const enterInCode = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if ($from.parent.type !== code) return false;
	const text = $from.parent.textContent;
	if (
		empty &&
		$from.parentOffset === text.length &&
		(text === "" || text.endsWith("\n"))
	) {
		if (text === "") return setKind("body")(state, dispatch);
		const tr = state.tr.delete($from.pos - 1, $from.pos);
		const after = tr.mapping.map($from.after());
		tr.insert(after, paragraph.create({ id: newId() }));
		tr.setSelection(TextSelection.create(tr.doc, after + 1));
		dispatch?.(tr.scrollIntoView());
		return true;
	}
	return newlineInCode(state, dispatch);
};
const backspace = (state, dispatch) => {
	if (!atStart(state)) return false;
	const { $from } = state.selection;
	const node = $from.parent;
	if (node.type === code) return setKind("body")(state, dispatch);
	if (node.attrs.listLevel > 0)
		return patchAttrs(state, dispatch, { listLevel: node.attrs.listLevel - 1 });
	if (node.attrs.kind !== "body")
		return patchAttrs(state, dispatch, { kind: "body" });
	const index = $from.index(0);
	if (index > 0) {
		const before = state.doc.child(index - 1);
		// An empty block before goes, so the text keeps its own block.
		if (before.isTextblock && before.content.size === 0) {
			dispatch?.(
				state.tr
					.delete($from.before() - before.nodeSize, $from.before())
					.scrollIntoView(),
			);
			return true;
		}
	}
	return false;
};
const indent = (step) => (state, dispatch) => {
	const { from, to } = state.selection;
	const tr = state.tr;
	state.doc.nodesBetween(from, to, (node, pos, parent, index) => {
		if (
			parent !== state.doc ||
			node.type !== paragraph ||
			!isListKind(node.attrs.kind)
		)
			return false;
		const above = index > 0 ? tr.doc.child(index - 1) : null;
		const max =
			above && isListKind(kindOf(above))
				? Math.min(8, above.attrs.listLevel + 1)
				: 0;
		const listLevel = Math.max(
			0,
			step > 0
				? Math.min(max, node.attrs.listLevel + 1)
				: node.attrs.listLevel - 1,
		);
		if (listLevel !== node.attrs.listLevel)
			tr.setNodeAttribute(pos, "listLevel", listLevel);
		return false;
	});
	if (tr.docChanged) dispatch?.(tr);
	return true;
};
const hardBreakAt = (state, dispatch) => {
	if (state.selection.$from.parent.type === code)
		return newlineInCode(state, dispatch);
	dispatch?.(
		state.tr.replaceSelectionWith(hardBreak.create(), true).scrollIntoView(),
	);
	return true;
};
export const style = (key, value) =>
	toggleMark(schema.marks[key], { value }, { removeWhenPresent: false });
export const editingKeys = {
	"Mod-z": undo,
	"Mod-y": redo,
	"Mod-Shift-z": redo,
	"Mod-b": style("fontWeight", "bold"),
	"Mod-i": style("fontStyle", "italic"),
	"Mod-Shift-x": style("textDecoration", "line-through"),
	"Mod-e": style("code", true),
	Enter: chainCommands(enterInCode, enter),
	"Mod-Enter": exitCode,
	"Shift-Enter": hardBreakAt,
	Backspace: chainCommands(deleteSelection, backspace),
	Tab: indent(1),
	"Shift-Tab": indent(-1),
};
const KIND_BY_PREFIX = {
	"#": "heading1",
	"＃": "heading1",
	"##": "heading2",
	"＃＃": "heading2",
	"###": "heading3",
	"＃＃＃": "heading3",
	"-": "bullet",
	"*": "bullet",
	"・": "bullet",
	">": "quote",
	"＞": "quote",
	"```": "code",
};
const prefixRule = new InputRule(
	/^(#{1,3}|＃{1,3}|[-*・]|[>＞]|```|1[.)．]|１[.．])[ 　]$/,
	(state, match, start, end) => {
		const { $from } = state.selection;
		if ($from.parent.type === code) return null;
		const kind = KIND_BY_PREFIX[match[1]] ?? "numbered";
		const attrs = { id: $from.parent.attrs.id, meta: $from.parent.attrs.meta };
		const tr = alone(state.tr).delete(start, end);
		const pos = $from.before();
		return kind === "code"
			? tr.setBlockType(pos + 1, undefined, code, attrs)
			: tr.setNodeMarkup(pos, null, { ...attrs, kind, listLevel: 0 });
	},
	{ inCode: false },
);
export const prefixRules = inputRules({ rules: [prefixRule] });
/** Takes another version of the document in, as one entry of the history; the caret keeps its block and offset. */
export const applyDocument = (state, nextDoc) => {
	const start = state.doc.content.findDiffStart(nextDoc.content);
	if (start === null) return null;
	let { a, b } = state.doc.content.findDiffEnd(nextDoc.content);
	const overlap = start - Math.min(a, b);
	if (overlap > 0) {
		a += overlap;
		b += overlap;
	}
	const readPoint = ($pos) => ({
		id: $pos.node(1)?.attrs.id,
		offset: $pos.depth > 0 ? $pos.parentOffset : 0,
	});
	const [anchor, head] = [
		readPoint(state.selection.$anchor),
		readPoint(state.selection.$head),
	];
	const tr = alone(state.tr).replace(start, a, nextDoc.slice(start, b));
	const find = ({ id, offset }) => {
		let found = null;
		tr.doc.forEach((node, pos) => {
			if (id && node.attrs.id === id && node.isTextblock)
				found = pos + 1 + Math.min(offset, node.content.size);
		});
		return found;
	};
	const [anchorPos, headPos] = [find(anchor), find(head)];
	return tr.setSelection(
		anchorPos !== null && headPos !== null
			? TextSelection.create(tr.doc, anchorPos, headPos)
			: Selection.near(
					tr.doc.resolve(
						Math.min(tr.mapping.map(state.selection.head), tr.doc.content.size),
					),
				),
	);
};
/** Into an empty body block the pasted blocks go whole, the first one's kind included; elsewhere the first one joins the block at the caret. */
export const handlePaste = (view, _, slice) => {
	const { $from, $to } = view.state.selection;
	const target = $from.parent;
	if (
		slice.content.childCount === 0 ||
		!$from.sameParent($to) ||
		target.type !== paragraph ||
		target.content.size > 0 ||
		target.attrs.kind !== "body"
	)
		return false;
	const tr = alone(view.state.tr).replaceWith(
		$from.before(),
		$from.after(),
		slice.content,
	);
	const end = $from.before() + slice.content.size;
	view.dispatch(
		tr
			.setSelection(Selection.near(tr.doc.resolve(end), -1))
			.setMeta("paste", true)
			.scrollIntoView(),
	);
	return true;
};
