# CoCreate-render

A declarative browser renderer with reactive array and object data, plus a separate stateless server-side HTML renderer. Take it for a spin in our [playground](https://CoCreateJS.com/docs/render).

![minified](https://img.badgesize.io/https://cdn.CoCreateJS.com/render/latest/CoCreate-render.min.js?style=flat-square&label=minified&color=orange)
![gzip](https://img.badgesize.io/https://cdn.CoCreateJS.com/render/latest/CoCreate-render.min.js?compression=gzip&style=flat-square&label=gzip&color=yellow)
![brotli](https://img.badgesize.io/https://cdn.CoCreateJS.com/render/latest/CoCreate-render.min.js?compression=brotli&style=flat-square&label=brotli)
![GitHub latest release](https://img.shields.io/github/v/release/CoCreateJS/render?style=flat-square)
![License](https://img.shields.io/github/license/CoCreateJS/render?style=flat-square)
![Hiring](https://img.shields.io/static/v1?style=flat-square&label=&message=Hiring&color=blueviolet)

![CoCreate-render](https://cdn.CoCreateJS.com/docs/CoCreate-render.gif)

## [Docs & Demo](https://CoCreateJS.com/docs/render)

For the browser contract and examples, see the guide below or the [documentation page](https://CoCreateJS.com/docs/render).

## Browser renderer

Each template owns its active render data and reconciles its rendered entries when that data changes. A source element's `render-query` identifies the target templates for values sent through `element.renderValue(data)`.

### Template markup

```html
<div array="apps" object="" key="records" render-query="#app-template"></div>

<template id="app-template" render-key="$data">
  <article>
    <h2>$item.name</h2>
    <span>$item.environment</span>
  </article>
</template>
```

`render-query` is on a source element. It selects template elements that receive the source element's `getValue()` result. A template is defined by `render-key`; `render-as` and `render-type` are optional modifiers. A native `<template>` or an element with the `template` attribute can define a template.

### Template attributes

| Attribute | Meaning |
| --- | --- |
| `render-key` | Required key path selected from the data passed to the template. Use `$data` for the complete data value. |
| `render-as` | Optional alias for the selected key in expressions. Without it, the key path supplies the alias. |
| `render-type="object"` | Treat a plain object at `render-key` as key/value entries. Arrays render as their items by default; a non-array value renders as one entry. |
| `render-direction="reverse"` | Place entries in reverse sibling order. |
| `render` | Optional JSON text used as initial data for the template. |
| `render-query` | On a source element, selector for the templates that receive the source value. |

Rendered element roots receive a `rendered-key` attribute containing their render alias. This is renderer metadata; application identity belongs in the template markup and data, for example `$item._id`.

### JavaScript API

```javascript
import { initialize, observe } from "@cocreate/render/client";

const template = document.querySelector("#app-template");
const render = initialize(template);

await render({
  records: [
    { name: "Ada", environment: "production" },
    { name: "Grace", environment: "staging" }
  ]
});

// The template owns a reactive data proxy. Native mutations reconcile its DOM.
render.data.records.push({ name: "Lin", environment: "development" });
await render.ready;

// Render initializes render-query sources and supplies renderValue(data).
const source = document.querySelector("[render-query]");
const nextData = { records: [{ name: "Lin", environment: "development" }] };
await source.renderValue(nextData);

// The browser entry calls observe() automatically. Call it with a root to scan
// a specific subtree and observe subsequently added render markup there.
observe(document.querySelector("#app"));
```

`initialize(template)` returns `template.render(data)`. The function exposes `render.data` (the reactive data) and `render.ready` (the latest reconciliation promise). Render initializes templates and `[render-query]` sources automatically. If a source does not already provide `renderValue`, Render adds it; the method resolves targets with `queryElements({ element: source, prefix: "render-" })` and calls each target template's `render(data)`. Render sends the source's current `getValue()` on initialization and when `render-query` changes. An `input` listener forwards values when the source itself emits an input event; Render does not dispatch that event. `RenderData(data, onChange)` is also exported for direct use. `disconnect(renderedRoot)` releases renderer ownership for a rendered entry.

Expressions use CoCreate Evaluate syntax, such as `$item.name` and `$data.records.0.name`. The renderer awaits expression evaluation before applying text, attribute, or value bindings.

This browser API replaces the previous `renderValue`, `sources`, and `renderedNodes` client API. Server imports remain at `@cocreate/render/server` and are unchanged.

## CDN

```html
<script src="https://cdn.CoCreateJS.com/render/latest/CoCreate-render.min.js"></script>
```

```html
<script src="https://cdn.CoCreateJS.com/render/latest/CoCreate-render.min.css"></script>
```

## NPM

```shell
$ npm i @cocreate/render
```

## yarn

```shell
$ yarn install @cocreate/render
```

# Table of Contents

-   [Table of Contents](#table-of-contents)
-   [Announcements](#announcements)
-   [Roadmap](#roadmap)
-   [How to Contribute](#how-to-contribute)
-   [About](#about)
-   [License](#license)

<a name="announcements"></a>

# Announcements

All updates to this library are documented in our [CHANGELOG](https://github.com/CoCreateJS/render/blob/master/CHANGELOG.md) and [releases](https://github.com/CoCreateJS/render/releases). You may also subscribe to email for releases and breaking changes.

<a name="roadmap"></a>

# Roadmap

If you are interested in the future direction of this project, please take a look at our open [issues](https://github.com/CoCreateJS/render/issues) and [pull requests](https://github.com/CoCreateJS/render/pulls). We would love to hear your feedback.

<a name="about"></a>

# About

CoCreate-render is guided and supported by the CoCreate Developer Experience Team.

Please Email the Developer Experience Team [here](mailto:develop@CoCreateJS.com) in case of any queries.

CoCreate-render is maintained and funded by CoCreate. The names and logos for CoCreate are trademarks of CoCreate, LLC.

<a name="contribute"></a>

# How to Contribute

We encourage contribution to our libraries (you might even score some nifty swag), please see our [CONTRIBUTING](https://github.com/CoCreateJS/render/blob/master/CONTRIBUTING.md) guide for details.

We want this library to be community-driven, and CoCreate led. We need your help to realize this goal. To help make sure we are building the right things in the right order, we ask that you create [issues](https://github.com/CoCreateJS/render/issues) and [pull requests](https://github.com/CoCreateJS/render/pulls) or merely upvote or comment on existing issues or pull requests.

We appreciate your continued support, thank you!

<a name="license"></a>

# License

This software is dual-licensed under the GNU Affero General Public License version 3 (AGPLv3) and a commercial license.

-   **Open Source Use**: For open-source projects and non-commercial use, this software is available under the AGPLv3. The AGPLv3 allows you to freely use, modify, and distribute this software, provided that all modifications and derivative works are also licensed under the AGPLv3. For the full license text, see the [LICENSE file](https://github.com/CoCreateJS/render/blob/master/LICENSE).

-   **Commercial Use**: For-profit companies and individuals intending to use this software for commercial purposes must obtain a commercial license. The commercial license is available when you sign up for an API key on our [website](https://CoCreateJS.com). This license permits proprietary use and modification of the software without the copyleft requirements of the AGPLv3. It is ideal for integrating this software into proprietary commercial products and applications.

If you have not purchased a commercial license and intend to use this software for commercial purposes, you are required to sign up for an API key on our website.


## Server

Render also provides a stateless server-side HTML renderer. Import it from `@cocreate/render/server`; the browser renderer remains available from `@cocreate/render`.

### Server rendering

The `HTML` function processes HTML strings, resolves nested file and database-backed content, applies state and metadata, and protects recursive includes from circular references.

```javascript
import { HTML } from '@cocreate/render/server';

const html = await HTML({
  file: {
    src: `<html><body><h1 array="posts" object="post-id" key="title"></h1></body></html>`,
    pathname: "/pages/dashboard.html",
    organizationId: "organization-id"
  },
  organization: { languages: ["en"] },
  urlObject: new URL("https://example.com/pages/dashboard.html"),
  lang: "en",
  theme: "dark",
  crud: crudInstance
});
```

### Server HTML attributes

The server renderer evaluates `src` for nested file fragments, `array` and `object` to resolve records, and `key` to place a value. It also supports `filter`, `value-type="outerHTML"`, `render-error`, `state-id`, and `state-overwrite`. Server rendering marks inserted content with `rendered="true"` so the browser does not fetch the same fragment again.
