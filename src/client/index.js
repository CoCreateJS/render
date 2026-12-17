/*
 * Copyright (C) 2023 CoCreate and Contributors.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 */

import { evaluateAsync } from "@cocreate/evaluate";
import { getValueFromObject, queryElements } from "@cocreate/utils";
import Observer from "@cocreate/observer";
import "@cocreate/element-prototype";
import "./index.css";

function RenderData(input, change) {
  const proxies = new WeakMap(), raw = new WeakMap();
  const methods = new Set(['splice','push','pop','shift','unshift','sort','reverse','fill','copyWithin']);
  let depth = 0, changes = [];
  function notify(target, key, before, after) {
    changes.push({target,key,before,after});
    if (!depth) flush();
  }
  function flush() { if (changes.length) { const batch = changes; changes = []; change(batch); } }
  function wrap(value) {
    if (!value || typeof value !== 'object') return value;
    if (raw.has(value)) return value;
    if (proxies.has(value)) return proxies.get(value);
    const proxy = new Proxy(value, {
      get(target,key,receiver) {
        if (Array.isArray(target) && methods.has(key)) return (...args) => {
          depth++;
          try { return Array.prototype[key].apply(receiver,args); }
          finally { if (!--depth) flush(); }
        };
        return wrap(Reflect.get(target,key,receiver));
      },
      set(target,key,value) {
        const before = target[key], after = raw.get(value) || value;
        const ok = Reflect.set(target,key,after);
        if (ok && !Object.is(before,after)) notify(target,key,before,after);
        return ok;
      },
      deleteProperty(target,key) {
        const before = target[key], exists = Object.hasOwn(target,key);
        const ok = Reflect.deleteProperty(target,key);
        if (ok && exists) notify(target,key,before,undefined);
        return ok;
      }
    });
    proxies.set(value,proxy); raw.set(proxy,value); return proxy;
  }
  return wrap(input);
}

const templateSelector = "template[render-key], [template][render-key]";
const sourceSelector = "[render-query]";
const observedSelector = `${templateSelector}, ${sourceSelector}`;
const internalMoves = new WeakMap();

function moveRenderedNode(previous, insert, node) {
	if (node.parentNode && node.nodeType === 1) {
		const moves = internalMoves.get(node) || [];
		moves.push({ parent: node.parentNode, previous: node.previousSibling, next: node.nextSibling });
		internalMoves.set(node, moves);
	}
	previous[insert](node);
}

function onRenderedRemoval({ target, mutationOrigin, move }) {
	// Moving an ancestor does not remove its descendants from their own template.
	if (move?.isDescendant) return;
	const moves = internalMoves.get(target);
	if (moves?.length && move) {
		const index = moves.findIndex(entry => entry.parent === mutationOrigin &&
			entry.previous === move.from.previousSibling && entry.next === move.from.nextSibling);
		if (index !== -1) {
			moves.splice(index, 1);
			if (!moves.length) internalMoves.delete(target);
			return;
		}
	}
	if (target.rendered?.template) target.rendered.disconnect();
}

function getDefinition(template) {
	if (template.tagName === "TEMPLATE") return template.content.cloneNode(true);

	const node = template.cloneNode(true);
	for (const attribute of [
		"template",
		"render",
		"render-key",
		"render-as",
		"render-type",
		"render-direction",
		"id",
		"hidden"
	])
		node.removeAttribute(attribute);

	const fragment = template.ownerDocument.createDocumentFragment();
	fragment.append(node);
	return fragment;
}

const getPath = (scope, key) =>
	key === "$data" ? scope.data : getValueFromObject(scope, key.replace(/^\$/, ""));

const createScope = (data) => ({
	...(data && !Array.isArray(data) && typeof data === "object" ? data : {}),
	data
});

const getIdentity = (item) =>
	item && typeof item === "object" ? (item.uuid ?? item) : item;

function getDirection(template) {
	return template.getAttribute("render-direction") === "reverse"
		? ["previousSibling", "before"]
		: ["nextSibling", "after"];
}

function findRenderedEntries(template, alias, step) {
	const roots = [];
	for (let node = template[step]; node; node = node[step]) {
		if (node.matches?.(templateSelector)) break;
		if (node.nodeType === 3 && !node.data.trim() && !node.rendered) continue;

		const state = node.rendered;
		if (state?.template === template) {
			if (!roots.includes(state.root)) roots.push(state.root);
		} else if (state && !state.template && state.alias === alias) {
			if (!roots.includes(state.root)) roots.push(state.root);
		} else {
			break;
		}
	}
	return roots;
}

export function disconnect(node) {
	const state = node.rendered;
	if (!state?.template) return;
	delete state.template;
	state.version++;
}

function collectBindings(node, state) {
	if (node.nodeType === 3 && node.data.includes("$"))
		state.bindings.push({ node, original: node.data });
	if (node.nodeType !== 1) return;
	if (node.matches(templateSelector)) {
		state.nested.push(node);
		return;
	}

	for (const attribute of node.attributes) {
		if (attribute.name.includes("$")) {
			state.bindings.push({
				node,
				original: attribute.name,
				attributeName: true,
				attributeValue: attribute.value,
				currentAttributeName: attribute.name
			});
		} else if (attribute.value.includes("$")) {
			state.bindings.push({ node: attribute, original: attribute.value });
		}
	}

	if (
		node.matches("[value-type], [set-value-type], textarea") &&
		node.childNodes.length === 1 &&
		node.firstChild.nodeType === 3 &&
		node.firstChild.data.includes("$")
	) {
		state.bindings.push({ node, original: node.firstChild.data, element: true });
		return;
	}

	for (const child of node.childNodes) collectBindings(child, state);
}

async function reconcile(template, scope, isCurrent = () => true) {
	if (!isCurrent()) return;
	const key = template.getAttribute("render-key");
	if (!key) return;

	const alias =
		template.getAttribute("render-as") ||
		(key === "$data" ? "item" : key.replace(/^\$/, ""));
	const value = getPath(scope, key);
	const fragment = getDefinition(template);
	const shape = [...fragment.childNodes]
		.map((node) => node.outerHTML ?? node.textContent)
		.join("");
	const fields =
		template.getAttribute("render-type") === "object" &&
		value &&
		!Array.isArray(value) &&
		typeof value === "object";
	const items = fields
		? Object.keys(value).map((fieldKey) => ({
				key: fieldKey,
				value: value[fieldKey],
				type: Array.isArray(value[fieldKey])
					? "array"
					: value[fieldKey] !== null && typeof value[fieldKey] === "object"
						? "object"
						: "string"
			}))
		: Array.isArray(value)
			? Array.from(value)
			: value == null
				? []
				: [value];

	const [step, insert] = getDirection(template);
	const previousEntries = findRenderedEntries(template, alias, step);
	const unused = new Set(previousEntries);
	const identityBuckets = new Map();
	for (const node of previousEntries) {
		const identity = node.rendered.identity;
		if (!identityBuckets.has(identity)) identityBuckets.set(identity, []);
		identityBuckets.get(identity).push(node);
	}

	let previous = template;
	for (let index = 0; index < items.length; index++) {
		if (!isCurrent()) return;
		const item = items[index];
		const identity = fields ? item.key : getIdentity(item);
		const candidates = identityBuckets.get(identity) || [];
		let node = candidates.find(
			(candidate) =>
				unused.has(candidate) &&
				candidate.rendered.shape === shape &&
				candidate.rendered.alias === alias &&
				(!candidate.rendered.template || candidate.rendered.template === template)
		);
		if (node) {
			unused.delete(node);
		} else {
			const copy = fragment.cloneNode(true);
			const nodes = [...copy.childNodes].filter(
				(part) => part.nodeType !== 3 || part.data.trim()
			);
			if (!nodes.length) continue;
			node = nodes[0];
			const state = {
				identity,
				shape,
				alias,
				root: node,
				nodes,
				bindings: [],
				nested: [],
				version: 0
			};
			state.disconnect = () => disconnect(node);
			for (const part of nodes) {
				part.rendered = state;
				if (part.nodeType === 1) part.setAttribute("rendered-key", alias);
				collectBindings(part, state);
			}
		}

		const state = node.rendered;
		state.template = template;
		const version = ++state.version;
		const isEntryCurrent = () =>
			isCurrent() && state.template === template && state.version === version;
		const context = { ...scope, index };
		const aliasParts = alias.split(".");
		let target = context;
		for (const part of aliasParts.slice(0, -1))
			target = target[part] = { ...target[part] };
		target[aliasParts.at(-1)] = item;
		state.data = item;
		state.scope = context;

		for (const binding of state.bindings) {
			const dependencies = new Set();
			const result = await evaluateAsync({
				executeAST: binding.original,
				payload: scope.data,
				scope: context,
				node: binding.node,
				dependencies,
				unresolved: "remove"
			});
			if (!isEntryCurrent()) break;
			binding.keys = dependencies;
			if (!Object.is(binding.last, result) || !binding.applied) {
				if (binding.attributeName) {
					const nextName = String(result ?? "").toLowerCase();
					const currentName = binding.currentAttributeName;
					if (/^[^\u0000-\u0020\"'<>/=]+$/.test(nextName)) {
						const value = binding.node.getAttribute(currentName) ?? binding.attributeValue;
						if (currentName !== nextName) binding.node.removeAttribute(currentName);
						binding.node.setAttribute(nextName, value);
						binding.currentAttributeName = nextName;
					}
				} else if (binding.element) binding.node.setValue(result, true);
				else if (binding.node.nodeType === 2) binding.node.value = result ?? "";
				else if (binding.node.textContent !== String(result ?? ""))
					binding.node.textContent = result ?? "";
				binding.last = result;
				binding.applied = true;
			}
		}
		if (!isEntryCurrent()) continue;

		const orderedNodes =
			step === "previousSibling" ? [...state.nodes].reverse() : state.nodes;
		for (const part of orderedNodes) {
			if (previous[step] !== part) moveRenderedNode(previous, insert, part);
			previous = part;
		}

		for (const nested of state.nested) {
			if (!isEntryCurrent()) break;
			if (nested.render?.data !== undefined) continue;
			if (nested.tagName !== "TEMPLATE") nested.hidden = true;
			await reconcile(nested, context, isEntryCurrent);
		}
	}

	if (isCurrent())
		for (const node of unused)
			if (node.rendered.template === template) {
				disconnect(node);
				for (const part of node.rendered.nodes) part.remove();
			}
}

/** Initialize a template and return its render function. */
export function initialize(template) {
	if (template.render) return template.render;
	if (template.tagName !== "TEMPLATE") template.hidden = true;

	let pending = Promise.resolve();
	let dirty = false;
	let activeData;
	let generation = 0;

	function schedule() {
		if (!dirty) {
			dirty = true;
			pending = pending.catch(() => {}).then(async () => {
				dirty = false;
				const version = generation;
				await reconcile(template, createScope(activeData), () => version === generation);
			});
		}
		return pending;
	}

	template.render = (data) => {
		const version = ++generation;
		activeData = RenderData(data, () => {
			if (version === generation) schedule();
		});
		return schedule();
	};
	Object.defineProperties(template.render, {
		data: { get: () => activeData },
		ready: { get: () => pending }
	});

	if (template.hasAttribute("render"))
		template.render(JSON.parse(template.getAttribute("render")));
	return template.render;
}

async function renderData(data) {
	const templates = queryElements({ element: this, prefix: "render-" });
	return Promise.all(
		templates.map((template) => (template.render || initialize(template))(data))
	);
}

function initializeSource(source) {
	if (source.matches(sourceSelector)) {
		source.renderData = renderData;
	} else if (source.renderData === renderData) {
		delete source.renderData;
	}
}

/** Initialize templates and render-query sources already in the document. */
export function observe(root = document) {
	const scan = (node) => {
		const elements = [
			...(node.matches?.(observedSelector) ? [node] : []),
			...(node.querySelectorAll?.(observedSelector) || [])
		];
		for (const element of elements) {
			if (element.matches(templateSelector) && !element.closest("[rendered-key]"))
				initialize(element);
			if (element.matches(sourceSelector)) initializeSource(element);
		}
	};

	void scan(root);
	const templatesObserver = Observer.init({
		name: "renderTemplates",
		types: ["addedNodes"],
		selector: templateSelector,
		callback: ({ target }) => scan(target)
	});
	const sourcesObserver = Observer.init({
		name: "renderSources",
		types: ["addedNodes"],
		selector: sourceSelector,
		callback: ({ target }) => scan(target)
	});
	const sourceAttributesObserver = Observer.init({
		name: "renderSourceAttributes",
		types: ["attributes"],
		attributeFilter: ["render-query"],
		callback: ({ target }) => initializeSource(target)
	});
	const removalsObserver = Observer.init({
		name: "renderRemovals",
		types: ["removedNodes"],
		selector: "[rendered-key]",
		callback: onRenderedRemoval
	});
	return [templatesObserver, sourcesObserver, sourceAttributesObserver, removalsObserver];
}

if (typeof document !== "undefined") observe();

export { RenderData };
