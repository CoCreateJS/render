// Experimental DOM-owned renderer. No global node registry.
import { evaluateAsync } from "@cocreate/evaluate";
import Observer from "@cocreate/observer";
import "@cocreate/element-prototype";
import { getValueFromObject } from "@cocreate/utils";

async function resolve(original, context, keys, node) {
	let executeAST = original;
	if (typeof original === "string" && /^[\[{]/.test(original.trim())) {
		try {
			executeAST = JSON.parse(original);
		} catch {}
	}
	return await evaluateAsync({
		executeAST,
		payload: context,
		node,
		dependencies: keys,
		unresolved: "remove"
	});
}

async function bind(node, context, owner) {
	const original =
		node.rendered?.placeholder ??
		(node.nodeType === 2
			? { name: node.name, value: node.value }
			: node.textContent);
	const keys = new Set();
	if (node.nodeType === 2) {
		const name = await resolve(original.name, context, keys, node);
		const value = await resolve(original.value, context, keys, node);
		const element = node.ownerElement;
		if (name !== node.name) {
			element.removeAttributeNode(node);
			owner.rendered.bindings.delete(node);
			element.setAttribute(name, value);
			node = element.getAttributeNode(name);
		} else node.value = value;
	} else if (node.nodeType === 1) {
		await node.setValue(await resolve(original, context, keys, node), true);
	} else node.textContent = await resolve(original, context, keys, node);
	node.rendered = { placeholder: original, keys, owner };
	owner.rendered.bindings.add(node);
}

async function walk(node, context, owner) {
	if (node.nodeType === 3) {
		if (node.textContent.includes("$")) await bind(node, context, owner);
		return;
	}
	if (node.nodeType !== 1) return;
	for (const attr of Array.from(node.attributes))
		if (attr.name.includes("$") || attr.value.includes("$"))
			await bind(attr, context, owner);
	// Whole-element bindings own their contents; mixed content keeps node-level bindings.
	if (
		node.childNodes.length === 1 &&
		node.firstChild.nodeType === 3 &&
		node.firstChild.textContent.includes("$") &&
		(node.hasAttribute("value-type") ||
			node.hasAttribute("set-value-type") ||
			node.matches("textarea,[component]")) &&
		(
			node.getAttribute("set-value-type") ||
			node.getAttribute("value-type") ||
			""
		).toLowerCase() !== "outerhtml"
	) {
		node.rendered = { placeholder: node.firstChild.textContent };
		await bind(node, context, owner);
		return;
	}
	for (const child of Array.from(node.childNodes)) {
		if (
			child.nodeType === 1 &&
			(child.hasAttribute("render-query") ||
				(child.hasAttribute("render") && ownedTemplate(child)))
		)
			await initialize(child, context);
		else if (child.nodeType === 1 && child.hasAttribute("render"))
			await renderTemplate(child, context, { nested: true });
		else await walk(child, context, owner);
	}
}

export async function renderTemplate(
	template,
	data,
	{ startingIndex = 0, append = false, nested = false, renderType } = {}
) {
	const key = template.getAttribute("render") || "object";
	const alias = template.getAttribute("render-as") || key;
	let input = getValueFromObject(data, key);
	if (input === undefined && data.data)
		input = getValueFromObject(data.data, key);
	if (input === undefined && /^[\[{]/.test(key.trim()))
		input = JSON.parse(key);
	if (key === "object" && input === undefined && Array.isArray(data.data))
		input = data.data;
	const type = renderType ?? template.getAttribute("render-type");
	if (type === "object" && Array.isArray(input) && input.length === 1)
		input = input[0];
	const fields =
		input !== null &&
		typeof input === "object" &&
		!Array.isArray(input) &&
		(nested || type === "object");
	const exclude = (template.getAttribute("render-exclude") || "")
		.split(",")
		.map((k) => k.trim());
	const include = template.getAttribute("render-include");
	const pattern = include ? new RegExp(include) : null;
	const items = fields
		? Object.entries(input)
				.filter(
					([k]) =>
						!exclude.includes(k) && (!pattern || pattern.test(k))
				)
				.map(([key, value]) => ({
					key,
					value,
					type: Array.isArray(value)
						? "array"
						: typeof value === "object"
							? "object"
							: "string"
				}))
		: Array.isArray(input)
			? input
			: input == null
				? []
				: [input];
	template.clones ??= new Map();
	template.renderData = { data, startingIndex, count: items.length };
	template.hidden = true;
	if (!append) {
		for (const clone of template.clones.values()) clone.remove();
		template.clones.clear();
	}
	let previous = Array.from(template.clones.values()).at(-1) || template;
	for (let i = 0; i < items.length; i++) {
		const item = items[i],
			index = startingIndex + i,
			id = String(fields ? item.key : (item?._id ?? item?.uuid ?? index));
		if (template.clones.has(id)) continue;
		let clone =
			template.tagName === "TEMPLATE"
				? template.content.cloneNode(true)
				: template.cloneNode(true);
		const root = clone.nodeType === 11 ? clone.firstElementChild : null;
		if (clone.nodeType === 11) {
			if (
				root &&
				[...clone.childNodes].every(
					(n) =>
						n === root ||
						(n.nodeType === 3 && !n.textContent.trim())
				)
			)
				clone = root;
			else {
				const wrapper = template.ownerDocument.createElement("div");
				wrapper.append(clone);
				clone = wrapper;
			}
		}
		clone.hidden = false;
		clone.setAttribute("render-clone", "");
		clone.setAttribute("eid", id);
		clone.template = template;
		const context = { ...data, index };
		const parts = alias.split(".");
		let scope = context;
		for (let j = 0; j < parts.length - 1; j++) {
			scope[parts[j]] = { ...scope[parts[j]] };
			scope = scope[parts[j]];
		}
		scope[parts.at(-1)] = item;
		if (fields) clone.setAttribute("renderedKey", item.key);
		clone.rendered = { data: context, index, bindings: new Set() };
		previous.after(clone);
		previous = clone;
		template.clones.set(id, clone);
		await walk(clone, context, clone);
	}
	template.renderData.count = template.clones.size;
	return template.clones;
}

function ownedTemplate(source) {
	return [...source.querySelectorAll("template")].find(
		(t) => t.parentElement.closest("[render],[render-query]") === source
	);
}

function inline(value, context) {
	if (value == null) return undefined;
	if (/^[\[{]/.test(value.trim())) return JSON.parse(value);
	return getValueFromObject(context, value);
}

export async function render({
	source,
	data,
	startingIndex = 0,
	append = false,
	parent = {}
}) {
	const selector = source.getAttribute("render-query");
	const templates = selector
		? [...source.ownerDocument.querySelectorAll(selector)].filter(
				(t) => !t.hasAttribute("render-clone")
			)
		: [ownedTemplate(source) || source];
	source.template = templates.length === 1 ? templates[0] : templates;
	source.renderData = data;
	const alias = source.getAttribute("render-as") || "data";
	const context = {
		...parent,
		...(data && !Array.isArray(data) ? data : {}),
		[alias]: data
	};
	source.rendered = { data, renderAs: alias, parent };
	for (const original of templates) {
		let template = original;
		if (
			original !== source &&
			original.renderSource &&
			original.renderSource !== source
		) {
			source.renderTemplates ??= new Map();
			template = source.renderTemplates.get(original);
			if (!template) {
				template = original.cloneNode(true);
				template.removeAttribute("id");
				source.append(template);
				source.renderTemplates.set(original, template);
			}
		}
		template.renderSource = source;
		if (template !== original) source.template = template;
		let ctx = context;
		if (!template.hasAttribute("render"))
			ctx = { ...context, object: data?.object ?? data };
		await renderTemplate(template, ctx, {
			startingIndex,
			append,
			renderType: source.getAttribute("render-type") ?? undefined
		});
	}
}

async function initialize(source, parent = {}) {
	if (
		source.hasAttribute("render-clone") ||
		source.tagName === "TEMPLATE" ||
		(source.renderSource && source.renderSource !== source)
	)
		return;
	const data = inline(source.getAttribute("render"), parent);
	if (data !== undefined) await render({ source, data, parent });
	else if (source.hasAttribute("render-query") && !source.template) {
		source.template = source.ownerDocument.querySelector(
			source.getAttribute("render-query")
		);
		source.rendered ??= {
			parent,
			renderAs: source.getAttribute("render-as") || "data"
		};
	}
}

async function init(element) {
	if (
		element &&
		!(element instanceof HTMLCollection) &&
		!Array.isArray(element)
	)
		element = [element];
	else if (!element)
		element = document.querySelectorAll("[render],[render-query]");
	for (const source of element) {
		if (
			!source.closest("template,[render-clone]") &&
			!source.parentElement?.closest("[render],[render-query]")
		)
			await initialize(source);
	}
}

export async function update(clone, key, value) {
	const context = clone.rendered.data;
	const parts = key.split(".");
	let target = context;
	for (let i = 0; i < parts.length - 1; i++) target = target[parts[i]];
	target[parts.at(-1)] = value;
	let count = 0;
	for (const node of Array.from(clone.rendered.bindings)) {
		if (
			[...node.rendered.keys].some(
				(k) =>
					k === key ||
					k.startsWith(key + ".") ||
					key.startsWith(k + ".")
			)
		) {
			await bind(node, context, clone);
			count++;
		}
	}
	return count;
}

export function remove(clone) {
	for (const [id, node] of clone.template.clones)
		if (node === clone) clone.template.clones.delete(id);
	clone.template.renderData.count = clone.template.clones.size;
	clone.remove();
}

Observer.init({
	name: "render",
	types: ["addedNodes"],
	selector: "[render], [render-query]",
	callback: async (mutation) => {
		if (!mutation.target.closest("[render-clone],template"))
			await init(mutation.target);
	}
});

Observer.init({
	name: "renderAttributes",
	types: ["attributes"],
	attributeFilter: ["render", "render-query"],
	callback: async (mutation) => {
		if (!mutation.target.closest("[render-clone],template"))
			await initialize(mutation.target);
	}
});

init();
