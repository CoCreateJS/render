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
	node.rendered = { placeholder: original, keys, owner, context };
	owner.rendered.bindings.add(node);
}

function isTemplateBoundary(node) {
	return node?.tagName === "TEMPLATE" || node?.hasAttribute("template");
}

const renderRootData = Symbol("renderRootData");
const renderScopeInfo = Symbol("renderScopeInfo");

function selectRenderKey(data, key) {
	if (key === "$data") return data?.[renderRootData] ?? data?.data ?? data;
	const scoped = getValueFromObject(data, key);
	return scoped;
}

function setPath(target, path, value) {
	const parts = path.split(".");
	let scope = target;
	for (let i = 0; i < parts.length - 1; i++) {
		scope[parts[i]] = { ...(scope[parts[i]] || {}) };
		scope = scope[parts[i]];
	}
	scope[parts.at(-1)] = value;
}

function renderAlias(template, key) {
	return template.getAttribute("render-as") ||
		(key === "$data" ? "item" : key);
}

function scopedContext(context, key, alias) {
	const scope = { ...context };
	setPath(scope, alias || key, selectRenderKey(context, key));
	Object.defineProperty(scope, renderScopeInfo, {
		value: { parent: context, key, alias: alias || key },
		enumerable: true
	});
	return scope;
}

function refreshScopedContext(context) {
	const info = context?.[renderScopeInfo];
	if (!info) return context;
	const parent = refreshScopedContext(info.parent);
	const refreshed = { ...parent };
	setPath(refreshed, info.alias, selectRenderKey(parent, info.key));
	Object.defineProperty(refreshed, renderScopeInfo, {
		value: info,
		enumerable: true
	});
	return refreshed;
}

async function walk(node, context, owner) {
	if (node.nodeType === 3) {
		if (node.textContent.includes("$")) await bind(node, context, owner);
		return;
	}
	if (node.nodeType !== 1) return;
	let nodeContext = context;
	if (node.hasAttribute("render-key") && !isTemplateBoundary(node)) {
		const key = node.getAttribute("render-key");
		const alias = node.getAttribute("render-as") || key;
		nodeContext = scopedContext(context, key, alias);
		node.renderedScope = { key, alias, context: nodeContext };
	}
	for (const attr of Array.from(node.attributes))
		if (attr.name.includes("$") || attr.value.includes("$"))
			await bind(attr, nodeContext, owner);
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
		await bind(node, nodeContext, owner);
		return;
	}
	for (const child of Array.from(node.childNodes)) {
		if (child.nodeType === 1 && isTemplateBoundary(child))
			await renderTemplate(child, nodeContext);
		else await walk(child, nodeContext, owner);
	}
}

export async function renderTemplate(
	template,
	data,
	{ startingIndex = 0, append = false } = {}
) {
	const key = template.getAttribute("render-key");
	if (!key)
		throw new TypeError("A render template requires a render-key attribute.");
	if (!isTemplateBoundary(template))
		throw new TypeError("Only an explicit template boundary can create clones.");
	const alias = renderAlias(template, key);
	const input = selectRenderKey(data, key);
	const type = template.getAttribute("render-type");
	const fields =
		input !== null &&
		typeof input === "object" &&
		!Array.isArray(input) &&
		type === "object";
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
			cloneKey = String(fields ? item.key : index);
		if (template.clones.has(cloneKey)) continue;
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
		clone.setAttribute("rendered-key", alias);
		clone.template = template;
		const context = { ...data, index };
		delete context[renderScopeInfo];
		setPath(context, alias, item);
		clone.rendered = { data: context, index, bindings: new Set() };
		previous.after(clone);
		previous = clone;
		template.clones.set(cloneKey, clone);
		await walk(clone, context, clone);
	}
	template.renderData.count = template.clones.size;
	return template.clones;
}

function ownedTemplate(source) {
	return [...source.querySelectorAll("template,[template]")].find(
		(t) => !t.hasAttribute("rendered-key") &&
			!t.parentElement?.closest("template,[template],[rendered-key]")
	);
}

function inline(value, context) {
	if (value == null) return undefined;
	if (/^[\[{]/.test(value.trim())) return JSON.parse(value);
	if (context?.[renderRootData] !== undefined) {
		return selectRenderKey(context, value);
	}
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
				(t) =>
					isTemplateBoundary(t) &&
					!t.hasAttribute("rendered-key") &&
					!t.parentElement?.closest("[rendered-key]")
			)
		: isTemplateBoundary(source)
			? [source]
			: [ownedTemplate(source)].filter(Boolean);
	source.template = templates.length === 1 ? templates[0] : templates;
	source.renderData = data;
	const context = {
		...parent,
		...(data && typeof data === "object" ? data : {})
	};
	if (!data || typeof data !== "object" || !Object.hasOwn(data, "data"))
		context.data = data;
	Object.defineProperty(context, renderRootData, {
		value: data,
		enumerable: true
	});
	source.rendered = { data, parent, context, bindings: new Set() };
	if (!templates.length) {
		let scope = context;
		if (source.hasAttribute("render-key")) {
			const key = source.getAttribute("render-key");
			const alias = source.getAttribute("render-as") ||
				(key === "$data" ? "item" : key);
			scope = scopedContext(context, key, alias);
			source.renderedScope = { key, alias, context: scope };
		}
		for (const child of Array.from(source.childNodes))
			await walk(child, scope, source);
		return;
	}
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
		await renderTemplate(template, context, {
			startingIndex,
			append
		});
	}
}

async function initialize(source, parent = {}) {
	if (
		source.hasAttribute("rendered-key") ||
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
		if (!isTemplateBoundary(source.template))
			throw new TypeError("render-query must select an explicit template boundary.");
		source.rendered ??= { parent };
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
		element = document.querySelectorAll("[render],[render-query],[render-key]");
	for (const source of element) {
		if (
			!source.closest("template,[rendered-key]") &&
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
			const nodeContext = refreshScopedContext(
				node.rendered.context ?? context
			);
			await bind(node, nodeContext, clone);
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
	selector: "[render], [render-query], [render-key]",
	callback: async (mutation) => {
		if (!mutation.target.closest("[rendered-key],template"))
			await init(mutation.target);
	}
});

Observer.init({
	name: "renderAttributes",
	types: ["attributes"],
	attributeFilter: ["render", "render-query", "render-key", "render-as", "render-type"],
	callback: async (mutation) => {
		if (!mutation.target.closest("[rendered-key],template"))
			await initialize(mutation.target);
	}
});

init();
