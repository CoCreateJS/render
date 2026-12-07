(async () => {
	const tests = [];
	const check = async (name, fn) => {
		try {
			tests.push({ name, pass: !!(await fn()) });
		} catch (error) {
			tests.push({ name, pass: false, error: String(error) });
		}
	};
	const source = document.querySelector("#source");
	const t = document.querySelector("#t");
	await render({
		source,
		data: {
			object: [
				{
					_id: "a",
					name: "Alpha",
					price: 2,
					selected: "name",
					children: [{ name: "Nested" }]
				},
				{ _id: "b", name: "Beta", price: 3, selected: "price" }
			]
		}
	});
	const a = t.clones.get("0");
	await check("array cloning", () => t.clones.size === 2);
	await check("ownership", () => source.template === t && a.template === t);
	await check(
		"sibling placeholders",
		() => a.querySelector("h2").textContent === "Alpha / 2"
	);
	await check(
		"attribute placeholder",
		() => a.querySelector("h2").title === "Alpha"
	);
	await check(
		"nested placeholder",
		() => a.querySelector("p").textContent === "Alpha"
	);
	await check(
		"nested list",
		() =>
			a.querySelector("section").clones.values().next().value
				.textContent === "Nested"
	);
	await check(
		"selective update",
		async () =>
			(await update(a, "item.price", 9)) === 1 &&
			a.querySelector("h2").textContent === "Alpha / 9"
	);
	await check("dynamic dependency", async () => {
		await update(a, "item.selected", "price");
		return (
			a.querySelector("p").textContent === "9" &&
			(await update(a, "item.price", 10)) === 2 &&
			a.querySelector("p").textContent === "10"
		);
	});
	await check("pagination append", async () => {
		await renderTemplate(
			t,
			{
				object: [
					{ _id: "c", name: "Gamma", price: 4, selected: "name" }
				]
			},
			{ startingIndex: 2, append: true }
		);
		return t.clones.size === 3 && t.clones.get("2").rendered.index === 2;
	});
	await check("delete", () => {
		remove(a);
		return !a.isConnected && t.clones.size === 2;
	});
	await check("object rendering", async () => {
		await renderTemplate(t, {
			object: { _id: "d", name: "Delta", price: 5, selected: "name" }
		});
		return (
			t.clones.size === 1 &&
			t.clones.get("0").querySelector("h2").textContent === "Delta / 5"
		);
	});

	const mixedSource = document.createElement("div");
	mixedSource.setAttribute("render-query", "#mixed-contract-template");
	const mixedTemplate = document.createElement("template");
	mixedTemplate.id = "mixed-contract-template";
	mixedTemplate.setAttribute("render-key", "records");
	mixedTemplate.setAttribute("render-as", "record");
	mixedTemplate.innerHTML = `
		<article>
			<h2>$record.name</h2>
			<ul>
				<template render-key="record.settings" render-as="setting" render-type="object">
					<li>$setting.key=$setting.value</li>
				</template>
			</ul>
			<template render-key="$data" render-as="whole">
				<footer>$whole.records.0.name/$whole.metadata.environment.0</footer>
			</template>
		</article>`;
	document.body.append(mixedSource, mixedTemplate);
	const mixedData = {
		records: [
			{
				_id: "mixed-record-1",
				name: "Ada",
				settings: { role: "admin", active: true }
			}
		],
		metadata: { environment: "Test" }
	};
	await check("mixed render contract", async () => {
		await render({ source: mixedSource, data: mixedData });
		const record = mixedTemplate.clones.get("0");
		const settings = record.querySelector("ul template").clones;
		const whole = record.querySelector("template[render-key='$data']").clones;
		return (
			mixedTemplate.clones.size === 1 &&
			record.getAttribute("rendered-key") === "record" &&
			!record.hasAttribute("eid") &&
			!record.hasAttribute("render-clone") &&
			record.querySelector("h2").textContent === "Ada" &&
			settings.size === 2 &&
			settings.get("role").textContent === "role=admin" &&
			settings.get("active").textContent === "active=true" &&
			whole.size === 1 &&
			whole.get("0").textContent === "Ada/T"
		);
	});
	const mixedSnapshot = mixedTemplate.clones.get("0")?.outerHTML;

	const root = document.createElement("div");
	root.setAttribute("template", "");
	root.setAttribute("render-key", "object");
	root.setAttribute("render-as", "doc");
	root.innerHTML =
		'<section template render-key="doc.settings" render-as="field" render-type="object"><label>$field.key:$field.type</label><input name="$field.key" value="$field.value"><i>$doc.name</i><aside template render-key="field.value" render-as="entry" render-type="object"><b>$entry.key=$entry.value</b></aside></section>';
	document.body.append(root);
	const settings = {
		theme: "dark",
		enabled: true,
		limits: { max: 10 },
		tags: ["a", "b"],
		empty: null
	};
	await renderTemplate(root, { object: { name: "Frankie", settings } });
	const fields = root.clones
		.values()
		.next()
		.value.querySelector("section").clones;
	await check(
		"nested object entries",
		() =>
			fields.size === 5 &&
			fields.get("theme").querySelector("label").textContent ===
				"theme:string"
	);
	await check(
		"editable key and value attributes",
		() =>
			fields.get("theme").querySelector("input").name === "theme" &&
			fields.get("theme").querySelector("input").value === "dark"
	);
	await check(
		"parent context retained",
		() => fields.get("theme").querySelector("i").textContent === "Frankie"
	);
	await check(
		"recursive object entries",
		() =>
			fields
				.get("limits")
				.querySelector("aside")
				.clones.get("max")
				.querySelector("b").textContent === "max=10"
	);
	await check(
		"mixed array and object types",
		() =>
			fields.get("tags").rendered.data.field.type === "array" &&
			fields.get("limits").rendered.data.field.type === "object" &&
			fields.get("tags").querySelector("aside").clones.size === 2
	);
	await check(
		"legacy scalar type and null",
		() =>
			fields.get("enabled").rendered.data.field.type === "string" &&
			fields.get("empty").rendered.data.field.value === null
	);
	await check("field dependency update", async () => {
		await update(fields.get("theme"), "field.value", "light");
		return fields.get("theme").querySelector("input").value === "light";
	});

	const src = document.createElement("div");
	src.setAttribute("render-query", "#fields");
	const ft = document.createElement("div");
	ft.id = "fields";
	ft.setAttribute("template", "");
	ft.setAttribute("render-key", "object");
	ft.setAttribute("render-type", "object");
	ft.setAttribute("render-as", "row.field");
	ft.setAttribute("render-exclude", "secret");
	ft.setAttribute("render-include", "^(name|secret)$");
	ft.textContent = "$row.field.key=$row.field.value";
	document.body.append(src, ft);
	await check("source object mode, dotted alias and filters", async () => {
		await render({
			source: src,
			data: { object: { name: "Alpha", secret: "x", other: 1 } }
		});
		return (
			ft.clones.size === 1 &&
			ft.clones.get("name").textContent === "name=Alpha"
		);
	});

	const host = document.createElement("div");
	host.setAttribute("render", '[{"name":"A"}]');
	host.innerHTML = '<template render-key="$data" render-as="object"><b>$object.name</b></template>';
	document.body.append(host);
	await check("inline JSON implicit native template", async () => {
		await initialize(host);
		return host.template.clones.get("0").textContent === "A";
	});
	const ext = document.createElement("template");
	ext.id = "external";
	ext.setAttribute("render-key", "object");
	ext.setAttribute("render-as", "contact");
	ext.innerHTML = "<b>$contact.name</b>";
	document.body.append(ext);
	const src2 = document.createElement("div");
	src2.setAttribute("render-query", "#external");
	document.body.append(src2);
	await check("query-only initialization", async () => {
		await initialize(src2);
		return src2.template === ext;
	});
	await check("source alias and external template", async () => {
		await render({
			source: src2,
			data: { object: [{ name: "B" }], filter: { count: 1 } }
		});
		return ext.clones.get("0").textContent === "B";
	});
	const src3 = src2.cloneNode();
	document.body.append(src3);
	await check("shared external template isolation", async () => {
		await render({
			source: src3,
			data: { object: [{ name: "C" }], filter: { count: 2 } }
		});
		return (
			src3.template.clones.get("0").textContent === "C" &&
			ext.clones.get("0").textContent === "B"
		);
	});

	const outer = document.createElement("div");
	outer.innerHTML =
		'<template render-key="$data" render-as="person"><article><template render-key="person.children" render-as="child"><b>$person.name</b><i>$child</i></template></article></template>';
	const outerData = [{ name: "Parent", children: ["Child"] }];
	document.body.append(outer);
	await check("nested source aliases", async () => {
		await render({ source: outer, data: outerData });
		const nested = outer.template.clones.get("0").querySelector("template");
		return (
			nested.clones.get("0").textContent === "ParentChild"
		);
	});

	const filterSource = document.createElement("div");
	filterSource.id = "filter-source";
	filterSource.setAttribute("render-query", "#filter-panel-template");
	const filterPanelTemplate = document.createElement("template");
	filterPanelTemplate.id = "filter-panel-template";
	filterPanelTemplate.setAttribute("render-key", "object");
	filterPanelTemplate.setAttribute("render-as", "app");
	filterPanelTemplate.innerHTML = String.raw`
	<div class="context-filter d-flex h-100 min-height:0 flex-column">
		<div class="context-sidebar-header">
			<h5 class="context-sidebar-title mb-0">
				<span>$app.singularName</span>
				<span>Filters</span>
			</h5>
			<button type="button" class="btn-close text-reset" aria-label="Close"></button>
		</div>
		<div class="context-sidebar-body flex-grow-1 min-height:0">
			<div class="mb-3" template="filter" render-key="app.fields" render-as="fields">
				<label class="form-label text-muted text-uppercase fw-semibold mb-1" for='$($fields.key + "-filter")'>
					$fields.label
				</label>
				<div class="$fields.attributes.class" data-type="$fields.attributes.type" data-placeholder='$("Enter " + $fields.label)' value-type="html">$fields.filterTemplate</div>
			</div>
		</div>
		<div class="context-sidebar-footer border-top text-center hstack gap-2">
			<button class="btn btn-light w-100">Clear Filter</button>
		</div>
	</div>`;
	document.body.append(filterSource, filterPanelTemplate);
	const appRecord = {
		_id: "app-42",
		singularName: "Task",
		fields: [
			{
				key: "name",
				label: "Name",
				attributes: { class: "form-control", type: "text" },
				filterTemplate:
					'<input id="name-filter" class="form-control" type="text" placeholder="Enter Name">'
			},
			{
				key: "status",
				label: "Status",
				attributes: { class: "form-select", type: "select" },
				filterTemplate:
					'<select id="status-filter" class="form-select" multiple><option value="open">Open</option><option value="closed">Closed</option></select>'
			}
		]
	};
	const databaseResponse = { object: [appRecord] };
	const simpleTemplate = document.createElement("template");
	simpleTemplate.setAttribute("render-key", "object");
	simpleTemplate.setAttribute("render-as", "app");
	simpleTemplate.innerHTML = "<span>$app.singularName</span>";
	document.body.append(simpleTemplate);
	await renderTemplate(simpleTemplate, databaseResponse);
	await check(
		"simple dollar expression renders the app name",
		() => simpleTemplate.clones.get("0").textContent === "Task"
	);
	const uuidTemplate = document.createElement("template");
	uuidTemplate.setAttribute("render-key", "object");
	uuidTemplate.innerHTML = "<span>$uuid()</span>";
	document.body.append(uuidTemplate);
	await renderTemplate(uuidTemplate, {
		object: [{ _id: "uuid-a" }, { _id: "uuid-b" }]
	});
	const generatedUuids = [
		uuidTemplate.clones.get("0").textContent,
		uuidTemplate.clones.get("1").textContent
	];
	await check(
		"uuid operator resolves in rendered HTML",
		() =>
			generatedUuids.every((value) => /^[0-9a-f-]{36}$/i.test(value)) &&
			generatedUuids[0] !== generatedUuids[1]
	);
	await render({ source: filterSource, data: databaseResponse });
	const renderedPanel = filterPanelTemplate.clones.get("0");
	renderedPanel.id = "filter-example-rendered";
	const fieldTemplate = renderedPanel.querySelector('[template="filter"]');
	const renderedFields = fieldTemplate.clones;
	await check(
		"converted filter example has no curly expressions",
		() =>
			!filterPanelTemplate.innerHTML.includes("{{") &&
			filterPanelTemplate.innerHTML.includes("$fields.filterTemplate")
	);
	await check(
		"database-shaped filter panel renders app and field values",
		() =>
			renderedPanel
				.querySelector("h5")
				.textContent.replace(/\s+/g, " ")
				.trim() === "Task Filters" &&
			renderedFields.size === 2 &&
			renderedFields
				.get("0")
				.querySelector("label")
				.textContent.trim() === "Name" &&
			renderedFields
				.get("1")
				.querySelector("label")
				.textContent.trim() === "Status"
	);
	await check(
		"filter example resolves dollar attributes and HTML values",
		() => {
			const name = renderedFields.get("0");
			const status = renderedFields.get("1");
			return (
				name.querySelector("label").htmlFor === "name-filter" &&
				name.querySelector("div").className === "form-control" &&
				name.querySelector("div").dataset.placeholder ===
					"Enter Name" &&
				name.querySelector("input#name-filter") !== null &&
				status.querySelector("label").htmlFor === "status-filter" &&
				status.querySelector("div").dataset.type === "select" &&
				status.querySelector("select#status-filter option")
					.textContent === "Open"
			);
		}
	);

	const zone = document.createElement("div");
	document.body.append(zone);
	const watched = document.createElement("div");
	watched.setAttribute("render", '[{"name":"D"}]');
	watched.innerHTML = '<template render-key="$data" render-as="object"><b>$object.name</b></template>';
	zone.append(watched);
	await new Promise((resolve) => setTimeout(resolve, 0));
	await check(
		"observer insertion",
		() => watched.template.clones.get("0").textContent === "D"
	);
	watched.setAttribute("render", '[{"name":"E"}]');
	await new Promise((resolve) => setTimeout(resolve, 0));
	await check(
		"observer attribute change",
		() => watched.template.clones.get("0").textContent === "E"
	);

	const values = document.createElement("template");
	values.setAttribute("render-key", "object");
	values.innerHTML =
		'<article><div value-type="html">$object.html</div><div value-type="text">$object.html</div><div value-type="text">$object.name <b>$object.name</b></div><textarea>$object.name</textarea></article>';
	document.body.append(values);
	await renderTemplate(values, {
		object: [{ html: "<em>Hi</em>", name: "A" }]
	});
	const vc = values.clones.get("0");
	await check(
		"HTML delegates to setValue",
		() =>
			vc.children[0].querySelector("em")?.textContent === "Hi" &&
			vc.children[0].mockSetValueCalls === 1
	);
	await check(
		"text delegates to setValue",
		() =>
			vc.children[1].textContent === "<em>Hi</em>" &&
			!vc.children[1].querySelector("em")
	);
	await check("mixed content preserves descendants", async () => {
		const b = vc.children[2].querySelector("b");
		await update(vc, "object.name", "B");
		return (
			b === vc.children[2].querySelector("b") &&
			b.textContent === "B" &&
			vc.children[3].value === "B"
		);
	});
	await check("element binding survives HTML replacement", async () => {
		await update(vc, "object.html", "<strong>New</strong>");
		return (
			vc.children[0].querySelector("strong")?.textContent === "New" &&
			vc.children[0].mockSetValueCalls === 2
		);
	});

	const bench = document.createElement("div");
	bench.setAttribute("template", "");
	bench.setAttribute("render-key", "object");
	bench.innerHTML = "<span>$object.name</span>";
	document.body.append(bench);
	const start = performance.now();
	await renderTemplate(bench, {
		object: Array.from({ length: 1000 }, (_, i) => ({
			_id: i,
			name: "Item " + i
		}))
	});
	return {
		tests,
		mixedSnapshot,
		benchmark: { records: 1000, renderMs: performance.now() - start }
	};
})();
