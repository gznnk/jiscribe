/* eslint-disable */
// The editable form of a document: flat blocks, one mark per field of a run's style.
import { Schema } from "prosemirror-model";

export const TAG_BY_KIND = {
	title: "h1",
	heading1: "h2",
	heading2: "h3",
	heading3: "h4",
	body: "p",
	bullet: "p",
	numbered: "p",
	quote: "p",
};
const STYLE_KEYS = [
	"link",
	"code",
	"highlight",
	"fontColor",
	"fontSize",
	"fontFamily",
	"fontWeight",
	"fontStyle",
	"textDecoration",
];
const cssOf = (key, value) =>
	({
		code: "background:color-mix(in srgb,currentColor 10%,transparent);border-radius:3px;font-family:'Source Code Pro','Noto Sans JP',monospace;-webkit-box-decoration-break:clone;box-decoration-break:clone",
		highlight: `background:${value}`,
		fontColor: `color:${value}`,
		fontSize: `font-size:${value}px`,
		fontFamily: `font-family:${value}`,
		fontWeight: `font-weight:${value}`,
		fontStyle: `font-style:${value}`,
		textDecoration: `text-decoration:${value}`,
	})[key];
const marks = {};
for (const key of STYLE_KEYS) {
	marks[key] = {
		attrs: { value: {} },
		inclusive: key !== "link",
		toDOM: (mark) =>
			key === "link"
				? [
						"a",
						{
							href: mark.attrs.value,
							rel: "noopener noreferrer",
							target: "_blank",
							"data-run-style": key,
							"data-value": JSON.stringify(mark.attrs.value),
						},
						0,
					]
				: [
						"span",
						{
							style: cssOf(key, mark.attrs.value),
							"data-run-style": key,
							"data-value": JSON.stringify(mark.attrs.value),
						},
						0,
					],
		parseDOM: [
			{
				tag: `[data-run-style=${key}]`,
				getAttrs: (el) => ({
					value: JSON.parse(el.getAttribute("data-value")),
				}),
			},
		],
	};
}
const blockAttrs = { id: { default: null }, meta: { default: null } };
export const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: {
			group: "block",
			content: "inline*",
			attrs: {
				...blockAttrs,
				kind: { default: "body" },
				listLevel: { default: 0 },
			},
			toDOM: (node) => [
				TAG_BY_KIND[node.attrs.kind],
				{
					class: "block",
					"data-id": node.attrs.id,
					"data-kind": node.attrs.kind,
					"data-level": node.attrs.listLevel,
				},
				0,
			],
			parseDOM: [
				{
					tag: "[data-kind]",
					getAttrs: (el) =>
						el.dataset.kind === "code"
							? false
							: {
									kind: el.dataset.kind,
									listLevel: Number(el.dataset.level ?? 0),
									id: el.dataset.id ?? null,
								},
				},
			],
		},
		codeBlock: {
			group: "block",
			content: "text*",
			marks: "_",
			code: true,
			defining: true,
			attrs: blockAttrs,
			toDOM: (node) => [
				"pre",
				{ class: "block", "data-id": node.attrs.id, "data-kind": "code" },
				["code", 0],
			],
			parseDOM: [
				{
					tag: "pre[data-kind=code]",
					preserveWhitespace: "full",
					getAttrs: (el) => ({ id: el.dataset.id ?? null }),
				},
			],
		},
		figure: {
			group: "block",
			atom: true,
			isolating: true,
			selectable: true,
			draggable: false,
			attrs: { ...blockAttrs, width: {}, height: {}, doc: {} },
			toDOM: (node) => ["div", { "data-figure": JSON.stringify(node.attrs) }],
			parseDOM: [
				{
					tag: "div[data-figure]",
					getAttrs: (el) => JSON.parse(el.dataset.figure),
				},
			],
		},
		hardBreak: {
			inline: true,
			group: "inline",
			selectable: false,
			linebreakReplacement: true,
			leafText: () => "\n",
			toDOM: () => ["br"],
			parseDOM: [{ tag: "br" }],
		},
		text: { group: "inline" },
	},
	marks,
});
export const kindOf = (node) =>
	node.type.name === "codeBlock"
		? "code"
		: node.type.name === "paragraph"
			? node.attrs.kind
			: null;
export const isListKind = (kind) => kind === "bullet" || kind === "numbered";
