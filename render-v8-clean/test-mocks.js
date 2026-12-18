// Test-only proposed Evaluate contract; not production implementation.
let mockUuidCounter = 0;

function getValueFromObject(data, path) {
	return path
		.replace(/\[(\d+)\]/g, ".$1")
		.split(".")
		.reduce((v, k) => v?.[k], data);
}
function evaluateSync({ executeAST, payload, dependencies, unresolved }) {
	if (executeAST === "$uuid()") {
		mockUuidCounter++;
		return `00000000-0000-4000-8000-${String(mockUuidCounter).padStart(12, "0")}`;
	}
	if (typeof executeAST === "string") {
		const operatorExpression = executeAST.match(/^\$\((.*)\)$/);
		if (operatorExpression) {
			const terms = operatorExpression[1].match(
				/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\$[\w.]+/g
			);
			return terms
				.map((term) => {
					if (term.startsWith("$")) {
						dependencies.add(term.slice(1));
						return getValueFromObject(payload, term.slice(1)) ?? "";
					}
					return term.slice(1, -1);
				})
				.join("");
		}
	}
	if (
		executeAST &&
		typeof executeAST === "object" &&
		!Array.isArray(executeAST) &&
		"$concat" in executeAST
	) {
		const resolve = (value) =>
			Array.isArray(value)
				? value.map(resolve)
				: typeof value === "string"
					? evaluateSync({
							executeAST: value,
							payload,
							dependencies,
							unresolved
						})
					: value;
		const args = resolve(executeAST.$concat);
		return Array.isArray(args[0])
			? args[0].flat().join("")
			: String(args[0] ?? "");
	}
	return executeAST.replace(
		/\$[\w]+(?:\.[\w]+|\[\$[\w]+(?:\.[\w]+)*\])*/g,
		(expression) => {
			let path = expression
				.slice(1)
				.replace(/\[(\$[^\]]+)\]/g, (_, ref) => {
					dependencies.add(ref.slice(1));
					return "." + getValueFromObject(payload, ref.slice(1));
				});
			dependencies.add(path);
			const value = getValueFromObject(payload, path);
			return value === undefined
				? unresolved === "remove"
					? ""
					: expression
				: value === null
					? ""
					: typeof value === "object"
						? JSON.stringify(value)
						: String(value);
		}
	);
}
async function evaluateAsync(options) {
	return evaluateSync(options);
}
const Observer = {
	init({ types, selector, attributeFilter, callback }) {
		const observer = new MutationObserver((records) => {
			for (const r of records) {
				if (r.type === "attributes") callback({ target: r.target });
				else
					for (const n of r.addedNodes)
						if (n.nodeType === 1) {
							if (n.matches(selector)) callback({ target: n });
							else
								for (const el of n.querySelectorAll(selector))
									callback({ target: el });
						}
			}
		});
		observer.observe(document, {
			subtree: true,
			childList: types.includes("addedNodes"),
			attributes: types.includes("attributes"),
			...(attributeFilter ? { attributeFilter } : {})
		});
		return observer;
	}
};

// Test-only subset of the Elements Prototype value application contract.
HTMLElement.prototype.setValue = function (value, skip) {
	this.mockSetValueCalls = (this.mockSetValueCalls || 0) + 1;
	const type =
		this.getAttribute("set-value-type") || this.getAttribute("value-type");
	if (this.matches("textarea,[component]")) this.value = value;
	else if (["text", "string", "textContent", "innerText"].includes(type))
		this.textContent = value;
	else this.innerHTML = value;
};
