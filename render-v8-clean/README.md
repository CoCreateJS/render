# CoCreate Render V8 integration prototype

V8 extends V7 with native `<template>` and `[template]` definitions, multi-node entries, forward/reverse sibling reconciliation and independent root rendering lifecycles. Each entry shares node-owned metadata across its root nodes. Attribute templates are hidden anchors; their clones omit the anchor ID, hidden and rendering-definition attributes. No enclosing dedicated container is required. Static unrelated siblings and foreign ownership delimit discovery. Data delivery is explicit via `template.render(data)` or `deliver(source)`; mutate `template.render.data` to schedule reconciliation. Nested templates inherit context. Independent roots are not automatically synchronized; use independent input objects if independent mutation is intended. Raw object writes bypass proxies.

`element.rendered.disconnect()` releases ownership without resetting values. For multi-node entries, callers must move the entire entry (`element.rendered.nodes`) together. Reconciliation checks identity, alias and serialized template shape before claiming. DOM moves do not trigger data reconciliation. Changed values are applied; unchanged values are skipped.

## JavaScript browser validation

Run `NODE_PATH=/home/ubuntu/.local/lib/node_modules node test.js` to execute the browser fixtures with JavaScript Playwright and Chromium. `test-fixtures.html` supplies the DOM, `test-scenarios.js` exercises rendering and mutation behavior, and `test-mocks.js` provides test-only Evaluate, Observer, Utils and Elements Prototype contracts. The runner also smoke-checks dot-index expressions against the real Evaluate package. Production imports in `render.js` remain unchanged. The runner prints rendered HTML snapshots and exits nonzero if a scenario fails.

## Outstanding integration

Production dependency compatibility, actual drag/drop integration, failed CRUD rollback, dynamic HTML subtree binding discovery, nested templates that are themselves top-level nodes in a multi-node entry, partial group relocation, shared raw object notification semantics, and async mutation races require further validation. Independently rendered nested templates retain their own data when a parent updates. Full reconciliation is used, not dependency-specific evaluation. Attribute anchors use `hidden`; CSS overriding `hidden` needs consideration.
