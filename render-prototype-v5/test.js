const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const here = __dirname;
const mocks = fs.readFileSync(path.join(here, "mocks.js"), "utf8");
const renderer = fs
	.readFileSync(path.join(here, "render.js"), "utf8")
	.replace(/^import .*;\s*$/gm, "")
	.replace(/export (async )?function/g, "$1function");
const runtime = `${mocks}\n${renderer}`;

async function main() {
	const { evaluateAsync } = await import("../../evaluate/src/client.js");
	const evaluatePayload = {
		app: { singularName: "Task" },
		fields: { key: "name", label: "Name" }
	};
	const evaluateChecks = [
		{
			name: "app label",
			value: await evaluateAsync({
				executeAST: "$app.singularName",
				payload: evaluatePayload
			})
		},
		{
			name: "combined placeholder",
			value: await evaluateAsync({
				executeAST: '$("Enter " + $fields.label)',
				payload: evaluatePayload
			})
		},
		{
			name: "generated id",
			value: await evaluateAsync({
				executeAST: '$($fields.key + "-filter")',
				payload: evaluatePayload
			})
		},
		{
			name: "lowercase string method",
			value: await evaluateAsync({
				executeAST: "$($app.singularName.toLowerCase())",
				payload: evaluatePayload
			})
		},
		{
			name: "uuid operator",
			value: await evaluateAsync({
				executeAST: "$uuid()",
				payload: evaluatePayload
			})
		}
	];
	const uuidPattern =
		/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
	if (
		evaluateChecks[0].value !== "Task" ||
		evaluateChecks[1].value !== "Enter Name" ||
		evaluateChecks[2].value !== "name-filter" ||
		evaluateChecks[3].value !== "task" ||
		!uuidPattern.test(evaluateChecks[4].value)
	)
		throw new Error("A real Evaluate expression check failed");
	console.log("Real Evaluate expressions:", evaluateChecks);

	const browser = await chromium.launch({ args: ["--no-sandbox"] });
	try {
		const page = await browser.newPage();
		await page.setContent(
			'<div id="source" render-query="#t"></div><article id="t" template render-key="object" render-as="item"><h2 title="$item.name">$item.name / $item.price</h2><p>$item[$item.selected]</p><section template render-key="item.children" render-as="child"><b>$child.name</b></section></article>'
		);
		await page.addStyleTag({
			path: path.join(here, "preview.css")
		});
		const scenarios = fs
			.readFileSync(path.join(here, "test-scenarios.js"), "utf8")
			.trimStart()
			.replace(/^;\s*/, "");
		const result = await page.evaluate(
			async ({ runtimeSource, scenarioSource }) => {
				return await new Function(
					`${runtimeSource}\nreturn ${scenarioSource}`
				)();
			},
			{ runtimeSource: runtime, scenarioSource: scenarios }
		);
		const screenshotPath = path.join(
			os.tmpdir(),
			"render-filter-example.png"
		);
		await page.locator("#filter-example-rendered").screenshot({
			path: screenshotPath
		});
		console.log(`Rendered HTML screenshot: ${screenshotPath}`);
		console.log("Mixed render HTML snapshot:");
		console.log(result.mixedSnapshot);
		const { mixedSnapshot, ...summary } = result;
		console.log(JSON.stringify(summary, null, 2));
		if (result.tests.some((test) => !test.pass)) process.exitCode = 1;
	} finally {
		await browser.close();
	}
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
