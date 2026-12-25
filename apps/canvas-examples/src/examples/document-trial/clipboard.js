/* eslint-disable */
// Copying out as ordinary HTML and pasting anything in as flat blocks.
import { DOMSerializer } from "prosemirror-model";
import { isListKind, kindOf, schema } from "./schema.js";
const base = DOMSerializer.fromSchema(schema);
export const clipboardSerializer = {
	serializeFragment: (fragment, options = {}, target) => {
		const doc = options.document ?? document;
		const out = target ?? doc.createDocumentFragment();
		let stack = [];
		fragment.forEach((node) => {
			const kind = kindOf(node);
			const dom = base.serializeNode(node, { document: doc });
			if (!isListKind(kind)) {
				stack = [];
				if (kind === "quote") {
					const quote = doc.createElement("blockquote");
					quote.append(dom);
					out.append(quote);
				} else out.append(dom);
				return;
			}
			const level = node.attrs.listLevel;
			stack.length = Math.min(stack.length, level + 1);
			while (stack.length <= level) {
				const list = doc.createElement(kind === "bullet" ? "ul" : "ol");
				(stack.length === 0
					? out
					: (stack.at(-1).lastElementChild ?? stack.at(-1))
				).append(list);
				stack.push(list);
			}
			const item = doc.createElement("li");
			for (const { name, value } of dom.attributes)
				item.setAttribute(name, value);
			item.append(...dom.childNodes);
			stack[level].append(item);
		});
		return out;
	},
	serializeNode: base.serializeNode.bind(base),
};
const BLOCK_TAGS =
	"address article aside blockquote dd div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tbody td tfoot th thead tr ul".split(
		" ",
	);
const isBlock = (el) => BLOCK_TAGS.includes(el.localName);
const HEADING_BY_TAG = {
	h1: "heading1",
	h2: "heading2",
	h3: "heading3",
	h4: "heading3",
	h5: "heading3",
	h6: "heading3",
};
const wrap = (doc, key, value, children) => {
	const el = doc.createElement(key === "link" ? "a" : "span");
	el.setAttribute("data-run-style", key);
	el.setAttribute("data-value", JSON.stringify(value));
	el.append(...children);
	return el;
};
export const transformPastedHTML = (html) => {
	const source = new DOMParser().parseFromString(html, "text/html");
	const slice = source
		.querySelector("[data-pm-slice]")
		?.getAttribute("data-pm-slice");
	const out = document.implementation.createHTMLDocument("");
	let open = null;
	const start = (context) => {
		open = out.createElement(context.kind === "code" ? "pre" : "p");
		open.dataset.kind = context.kind;
		open.dataset.level = String(context.level);
		if (context.id) open.dataset.id = context.id;
		out.body.append(open);
	};
	const inline = (node, context) => {
		if (node.nodeType === 3) {
			const text = context.isPre
				? node.data
				: node.data.replace(/[\t\n\r ]+/g, " ");
			return text === "" ||
				(text === " " && !open?.textContent && !context.isPre)
				? []
				: [out.createTextNode(text)];
		}
		if (
			node.nodeType !== 1 ||
			["script", "style", "meta", "title", "head"].includes(node.localName)
		)
			return [];
		if (node.localName === "br")
			return [
				context.isPre ? out.createTextNode("\n") : out.createElement("br"),
			];
		let children = [...node.childNodes].flatMap((child) =>
			inline(child, context),
		);
		if (children.length === 0) return [];
		if (node.dataset.runStyle)
			return [
				wrap(
					out,
					node.dataset.runStyle,
					JSON.parse(node.dataset.value),
					children,
				),
			];
		const css = node.style;
		const isBoldTag =
			["b", "strong"].includes(node.localName) &&
			css.fontWeight !== "normal" &&
			css.fontWeight !== "400";
		if (isBoldTag || css.fontWeight === "bold" || Number(css.fontWeight) >= 600)
			children = [wrap(out, "fontWeight", "bold", children)];
		if (["i", "em"].includes(node.localName) || css.fontStyle === "italic")
			children = [wrap(out, "fontStyle", "italic", children)];
		if (
			["s", "del", "strike"].includes(node.localName) ||
			css.textDecorationLine === "line-through"
		)
			children = [wrap(out, "textDecoration", "line-through", children)];
		if (node.localName === "code" && !context.isPre)
			children = [wrap(out, "code", true, children)];
		if (
			node.localName === "a" &&
			/^(https?|mailto):/i.test(node.getAttribute("href") ?? "")
		)
			children = [wrap(out, "link", node.getAttribute("href"), children)];
		return children;
	};
	const walk = (parent, context) => {
		for (const node of parent.childNodes) {
			if (
				node.nodeType === 1 &&
				(isBlock(node) || [...node.querySelectorAll("*")].some(isBlock))
			) {
				const tag = node.localName;
				open = null;
				if (node.dataset.figure) {
					out.body.append(out.importNode(node, true));
					continue;
				}
				const own = node.dataset.kind
					? {
							kind: node.dataset.kind,
							level: Number(node.dataset.level ?? 0),
							id: node.dataset.id,
						}
					: null;
				const next = own
					? { ...context, ...own, isPre: own.kind === "code" }
					: HEADING_BY_TAG[tag]
						? { ...context, kind: HEADING_BY_TAG[tag] }
						: tag === "blockquote"
							? { ...context, kind: "quote" }
							: tag === "pre"
								? { ...context, kind: "code", isPre: true }
								: tag === "ul" || tag === "ol"
									? {
											...context,
											list: tag === "ul" ? "bullet" : "numbered",
											depth: (context.depth ?? -1) + 1,
										}
									: tag === "li"
										? {
												...context,
												kind: context.list ?? "bullet",
												level: context.depth ?? 0,
											}
										: context;
				if (own && node.childNodes.length === 0) start(next);
				walk(node, next);
				open = null;
				continue;
			}
			if (
				open === null &&
				node.nodeType === 3 &&
				node.data.trim() === "" &&
				!context.isPre
			)
				continue;
			const children = inline(node, context);
			if (children.length === 0) continue;
			if (open === null) start(context);
			open.append(...children);
		}
	};
	walk(source.body, { kind: "body", level: 0, isPre: false });
	if (slice && out.body.firstElementChild)
		out.body.firstElementChild.setAttribute("data-pm-slice", slice);
	return out.body.innerHTML;
};
