const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const here = __dirname;
const mocks = fs.readFileSync(path.join(here, "test-mocks.js"), "utf8");
const renderData = fs
	.readFileSync(path.join(here, "render-data.js"), "utf8")
	.replace(/^export function /gm, "function ");
const renderer = fs
	.readFileSync(path.join(here, "render.js"), "utf8")
	.replace(/^import .*;\s*$/gm, "")
	.replace(/^export function /gm, "function ");
const runtime = `${mocks}\n${renderData}\n${renderer}`;

async function main() {
	const { evaluateAsync } = await import("../../evaluate/src/client.js");
	const evaluatePayload = {
		whole: {
			records: [{ name: "Ada" }],
			metadata: { environment: "Test" }
		}
	};
	const evaluateChecks = [
		await evaluateAsync({
			executeAST: "$whole.records.0.name",
			payload: evaluatePayload
		}),
		await evaluateAsync({
			executeAST: "$whole.metadata.environment.0",
			payload: evaluatePayload
		})
	];
	if (evaluateChecks[0] !== "Ada" || evaluateChecks[1] !== "T")
		throw new Error(`Real Evaluate smoke check failed: ${evaluateChecks}`);
	console.log("Real Evaluate dot-index checks:", evaluateChecks);

	const browser = await chromium.launch({ args: ["--no-sandbox"] });
	try {
		const page = await browser.newPage();
		const fixtures = fs.readFileSync(
			path.join(here, "test-fixtures.html"),
			"utf8"
		);
		await page.setContent(fixtures);
		const scenarios = fs.readFileSync(
			path.join(here, "test-scenarios.js"),
			"utf8"
		);
		const result = await page.evaluate(
			async ({ runtimeSource, scenarioSource }) =>
				new Function(`${runtimeSource}\nreturn ${scenarioSource}`)(),
			{ runtimeSource: runtime, scenarioSource: scenarios }
		);

		const failed = result.tests.filter((test) => !test.pass);
		console.log(`${result.tests.length - failed.length}/${result.tests.length} browser scenarios passed`);
		for (const snapshot of Object.entries(result.snapshots)) {
			console.log(`Rendered ${snapshot[0]} HTML:`);
			for (const html of snapshot[1]) console.log(html);
		}
		if (failed.length) {
			console.error("Failed scenarios:", JSON.stringify(failed, null, 2));
			process.exitCode = 1;
		}
	} finally {
		await browser.close();
	}
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
