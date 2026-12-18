# CoCreate Render — V5 contract prototype

`render({ source, data })` supplies the renderer with the complete data object. The `render` attribute on a source may provide initial JSON or a path to data in an inherited context. A source can use `render-query` to select its template.

## Template contract

A repeatable template is an explicit boundary: either an HTML `<template>` element or an element marked with the existing `template` attribute. Each template must have `render-key`. The key selects the value to render from the current data context. The reserved key `$data` selects the complete input value.

`render-as` is optional. If present, it names each selected item in that template's expression scope. If absent, the render-key path is used as the alias; `$data` uses the default alias `item` because `$data` is reserved for selecting the complete input. A template's `render-type` is also optional and only interprets the selected value; `render-type="object"` renders an object as `{ key, value, type }` entries. Arrays render their items directly. An object without that type is treated as one item.

An element with `render-key` can also establish a data scope without being a template boundary. Its `render-as` alias defaults to the key path; its existing subtree is evaluated in that scope without cloning. Only an explicit template boundary creates and owns rendered nodes. Each output root receives `rendered-key`, whose value is the effective scope name (`render-as` or the default alias). Clone bookkeeping stays on the template and uses array positions or object-entry keys; the renderer does not generate `eid` or `render-clone` attributes.

Example:

```html
<div id="source" render-query="#people"></div>
<template id="people" render-key="object" render-as="person">
  <article>
    <template render-key="person.addresses" render-as="address">
      <span>$person.name — $address.city</span>
    </template>
  </article>
</template>
```

The prototype uses `evaluateAsync`, Observer, the Elements Prototype API, and Utils. It writes a preview screenshot to `/tmp/render-filter-example.png` when its browser harness runs. The harness and fixtures should be kept aligned with this contract before using them to validate behavior.
