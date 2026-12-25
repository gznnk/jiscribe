/* eslint-disable */
// What stands before each block: a pure function of the kinds, put on the blocks' own elements.
import { DOMSerializer } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import { isListKind, kindOf } from "./schema.js";
const letter = (n) => String.fromCharCode(96 + ((n - 1) % 26) + 1);
const roman = (n) => {
	let s = "";
	for (const [v, r] of [
		[10, "x"],
		[9, "ix"],
		[5, "v"],
		[4, "iv"],
		[1, "i"],
	])
		while (n >= v) {
			s += r;
			n -= v;
		}
	return s;
};
export const calcMarkers = (blocks) => {
	const chapter = [0, 0, 0];
	let list = [];
	return blocks.map(({ kind, listLevel }) => {
		if (!isListKind(kind)) list = [];
		if (kind === "heading1") {
			chapter[0]++;
			chapter[1] = chapter[2] = 0;
			return `${chapter[0]}.`;
		}
		if (kind === "heading2") {
			chapter[1]++;
			chapter[2] = 0;
			return `${chapter[0]}.${chapter[1]}`;
		}
		if (kind === "heading3") {
			chapter[2]++;
			return chapter.join(".");
		}
		if (kind === "bullet") {
			list.length = Math.min(list.length, listLevel + 1);
			list[listLevel] = 0;
			return "•◦▪"[listLevel % 3];
		}
		if (kind === "numbered") {
			list.length = Math.min(list.length, listLevel + 1);
			const n = (list[listLevel] = (list[listLevel] ?? 0) + 1);
			return [`${n}.`, `${letter(n)}.`, `${roman(n)}.`][listLevel % 3];
		}
		return null;
	});
};
const readBlocks = (doc) => {
	const blocks = [];
	doc.forEach((node) =>
		blocks.push({ kind: kindOf(node), listLevel: node.attrs.listLevel ?? 0 }),
	);
	return blocks;
};
const keepsMarkers = (before, after) => {
	if (before.childCount !== after.childCount) return false;
	for (let i = 0; i < after.childCount; i++) {
		const a = before.child(i),
			b = after.child(i);
		if (
			a !== b &&
			(kindOf(a) !== kindOf(b) || a.attrs.listLevel !== b.attrs.listLevel)
		)
			return false;
	}
	return true;
};
/** Walks the blocks' elements beside the markers and sets the ones that differ, those of an element drawn anew included. */
const putMarkers = (view, markers) => {
	let el = view.dom.firstElementChild;
	for (const marker of markers) {
		if (el === null) return;
		if ((el.dataset.marker ?? null) !== marker) {
			if (marker === null) delete el.dataset.marker;
			else el.dataset.marker = marker;
		}
		el = el.nextElementSibling;
	}
};
export const markersPlugin = new Plugin({
	state: {
		init: (_, state) => calcMarkers(readBlocks(state.doc)),
		apply: (tr, markers, before) =>
			!tr.docChanged || keepsMarkers(before.doc, tr.doc)
				? markers
				: calcMarkers(readBlocks(tr.doc)),
	},
	view: (view) => {
		putMarkers(view, markersPlugin.getState(view.state));
		return {
			update: (_, before) => {
				if (before.doc !== view.state.doc)
					putMarkers(view, markersPlugin.getState(view.state));
			},
		};
	},
});
const drawBlock = (node) => ({
	...DOMSerializer.renderSpec(document, node.type.spec.toDOM(node)),
	ignoreMutation: (mutation) =>
		mutation.type === "attributes" && mutation.attributeName === "data-marker",
});
export const blockViews = { paragraph: drawBlock, codeBlock: drawBlock };
