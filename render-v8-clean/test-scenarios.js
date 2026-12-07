(async () => {
	const tests = [];
	const check = async (name, fn) => {
		try {
			tests.push({ name, pass: !!(await fn()) });
		} catch (error) {
			tests.push({ name, pass: false, error: String(error) });
		}
	};
	const byIdentity = (template, identity) =>
		[...template.parentElement.children].find(
			(node) =>
				node.rendered?.template === template &&
				node.rendered.root === node &&
				Object.is(node.rendered.identity, identity)
		);
	const roots = (template) =>
		[...template.parentElement.children].filter(
			(node) =>
				node.rendered?.template === template &&
				node.rendered.root === node
		);
	const settle = async (template) => template.render.ready;

	const source = document.querySelector("#people-source");
	const people = document.querySelector("#people-template");
	const initial = {
		records: [
			{
				_id: "person-a",
				name: "Ada",
				profile: { city: "London" },
				tags: ["math", "computing"]
			},
			{
				_id: "person-b",
				name: "Grace",
				profile: { city: "Arlington" },
				tags: ["navy"]
			}
		]
	};
	source.getValue = () => initial;
	observe(document);
	await settle(people);
	let ada = byIdentity(people, "person-a");
	let grace = byIdentity(people, "person-b");
	await check(
		"source delivery renders array records and nested arrays",
		() =>
			roots(people).length === 2 &&
			ada.querySelector("h2").textContent === "Ada" &&
			ada.querySelector(".city").textContent === "London" &&
			ada.querySelectorAll("li").length === 2 &&
			grace.querySelector("li").textContent === "navy"
	);
	await check(
		"rendered roots carry the effective rendered-key",
		() =>
			ada.getAttribute("rendered-key") === "person" &&
			!ada.hasAttribute("eid") &&
			!ada.hasAttribute("render-clone")
	);
	await check("nested mutation refreshes its owning top-level item", async () => {
		const sameNode = ada;
		people.render.data.records[0].profile.city = "Oxford";
		await settle(people);
		ada = byIdentity(people, "person-a");
		return ada === sameNode && ada.querySelector(".city").textContent === "Oxford";
	});
	await check("array push adds an output node", async () => {
		people.render.data.records.push({
			_id: "person-c",
			name: "Katherine",
			profile: { city: "Hampton" },
			tags: []
		});
		await settle(people);
		return roots(people).length === 3 && byIdentity(people, "person-c")?.querySelector("h2").textContent === "Katherine";
	});
	await check("array splice removes one node and preserves the other identities", async () => {
		people.render.data.records.splice(0, 1);
		await settle(people);
		return roots(people).length === 2 &&
			!byIdentity(people, "person-a") &&
			byIdentity(people, "person-b") === grace &&
			roots(people)[0] === grace;
	});
	await check("assigning a sliced array reconciles the rendered collection", async () => {
		const before = byIdentity(people, "person-c");
		people.render.data.records = people.render.data.records.slice(1);
		await settle(people);
		return roots(people).length === 1 &&
			byIdentity(people, "person-c") === before &&
			roots(people)[0] === before;
	});
	await check("nested array push renders nested output", async () => {
		people.render.data.records[0].tags.push("compiler");
		await settle(people);
		const katherine = byIdentity(people, "person-c");
		return [...katherine.querySelectorAll("li")].map((n) => n.textContent).join(",") === "compiler";
	});

	const settings = document.querySelector("#settings-template");
	initialize(settings);
	settings.render({ settings: { theme: "dark", enabled: true } });
	await settle(settings);
	await check("render-type object creates entry nodes", () =>
		roots(settings).length === 2 &&
		byIdentity(settings, "theme")?.textContent === "theme=dark"
	);
	await check("object property deletion removes its entry node", async () => {
		const theme = byIdentity(settings, "theme");
		delete settings.render.data.settings.theme;
		await settle(settings);
		return roots(settings).length === 1 &&
			!byIdentity(settings, "theme") &&
			byIdentity(settings, "enabled").textContent === "enabled=true" &&
			theme.isConnected === false;
	});
	await check("object property assignment adds an entry node", async () => {
		settings.render.data.settings.layout = "compact";
		await settle(settings);
		return byIdentity(settings, "layout")?.textContent === "layout=compact";
	});

	const multi = document.querySelector("#multi-template");
	initialize(multi);
	multi.render([
		{ _id: "m1", label: "First", value: "one" },
		{ _id: "m2", label: "Second", value: "two" }
	]);
	await settle(multi);
	let first = byIdentity(multi, "m1");
	let second = byIdentity(multi, "m2");
	await check("multi-node entries stay grouped and ordered", () =>
		roots(multi).length === 2 &&
		first.rendered.nodes.length === 2 &&
		first.rendered.nodes[1].textContent === "one" &&
		second.rendered.nodes[1].textContent === "two"
	);
	await check("array reorder moves existing multi-node entries", async () => {
		multi.render.data.reverse();
		await settle(multi);
		return byIdentity(multi, "m2") === second &&
			byIdentity(multi, "m1") === first &&
			roots(multi)[0] === second;
	});

	const reverse = document.querySelector("#reverse-template");
	initialize(reverse);
	reverse.render([
		{ _id: "r1", label: "One", value: "1" },
		{ _id: "r2", label: "Two", value: "2" }
	]);
	await settle(reverse);
	await check("reverse direction inserts grouped items before the template", () => {
		const entries = roots(reverse);
		return entries.length === 2 &&
			entries[0].rendered.identity === "r2" &&
			entries[1].rendered.identity === "r1" &&
			entries[1].rendered.nodes.at(-1).nextElementSibling === reverse;
	});

	const attributeTemplate = document.querySelector("#attribute-template");
	initialize(attributeTemplate);
	attributeTemplate.render({ records: [{ name: "Lin" }] });
	await settle(attributeTemplate);
	const attributeClone = roots(attributeTemplate)[0];
	await check("attribute placeholders update the actual attribute", () =>
		attributeClone.querySelector("strong").getAttribute("data-name") === "Lin"
	);
	await check("observer delivers data from newly added source and template", async () => {
		const dynamicTemplate = document.createElement("template");
		dynamicTemplate.id = "dynamic-template";
		dynamicTemplate.setAttribute("render-key", "$data");
		dynamicTemplate.setAttribute("render-as", "value");
		dynamicTemplate.innerHTML = "<b>$value.label</b>";
		const dynamicSource = document.createElement("div");
		dynamicSource.setAttribute("render-query", "#dynamic-template");
		dynamicSource.getValue = () => [{ label: "Observer" }];
		document.body.append(dynamicTemplate, dynamicSource);
		await new Promise((resolve) => setTimeout(resolve, 0));
		await settle(dynamicTemplate);
		return roots(dynamicTemplate)[0]?.textContent === "Observer";
	});
	await check("render-query can deliver independent data to a nested template", async () => {
		const parentTemplate = document.createElement("template");
		parentTemplate.id = "independent-parent-template";
		parentTemplate.setAttribute("render-key", "records");
		parentTemplate.setAttribute("render-as", "record");
		parentTemplate.innerHTML = `
			<article>
				<h2>$record.name</h2>
				<section>
					<template class="independent-nested" render-key="rows" render-as="row">
						<span>$row.label</span>
					</template>
				</section>
			</article>`;
		document.body.append(parentTemplate);
		initialize(parentTemplate);
		parentTemplate.render({ records: [{ _id: "parent-1", name: "Parent" }] });
		await settle(parentTemplate);
		const parentRoot = roots(parentTemplate)[0];
		const nestedTemplate = parentRoot.querySelector(".independent-nested");
		const independentSource = document.createElement("div");
		independentSource.setAttribute("render-query", ".independent-nested");
		independentSource.getValue = () => ({ rows: [{ label: "Independent" }] });
		document.body.append(independentSource);
		await deliver(independentSource);
		return roots(nestedTemplate)[0]?.textContent === "Independent";
	});
	await check("independent nested data remains owned after a parent update", async () => {
		const parentTemplate = document.querySelector("#independent-parent-template");
		const parentRoot = roots(parentTemplate)[0];
		const nestedTemplate = parentRoot.querySelector(".independent-nested");
		nestedTemplate.render.data.rows.push({ label: "Second" });
		await settle(nestedTemplate);
		const beforeParentUpdate = roots(nestedTemplate).map((node) => node.textContent).join(",");
		parentTemplate.render.data.records[0].name = "Parent updated";
		await settle(parentTemplate);
		return beforeParentUpdate === "Independent,Second" &&
			roots(nestedTemplate).map((node) => node.textContent).join(",") === "Independent,Second";
	});

	return {
		tests,
		snapshots: {
			people: roots(people).map((node) => node.outerHTML),
			settings: roots(settings).map((node) => node.outerHTML),
			multi: roots(multi).map((node) => node.rendered.nodes.map((part) => part.outerHTML)),
			reverse: roots(reverse).map((node) => node.rendered.nodes.map((part) => part.outerHTML)),
			attribute: roots(attributeTemplate).map((node) => node.outerHTML),
			dynamic: roots(document.querySelector("#dynamic-template")).map((node) => node.outerHTML),
			independentNested: roots(document.querySelector("#independent-parent-template")).map((parent) => ({
				parent: parent.outerHTML,
				nested: roots(parent.querySelector(".independent-nested")).map((node) => node.outerHTML)
			}))
		}
	};
})();
