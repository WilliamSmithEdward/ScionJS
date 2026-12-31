# ScionJS Step-by-Step Tutorial

From a single zero-build HTML file to Symfony Twig SSR adoption, cancellable async workflows, fragment swaps, and StarfallCSS integration.

---

## Chapter 1: Your First Graft (Zero Build)

ScionJS runs directly from native ES Modules with no bundler. HTML owns the DOM tree; ScionJS grafts reactive state onto existing nodes.

```html
<section data-sc="greeter" data-sc-prop-default-name="Ada">
  <input type="text" data-sc-bind="value=name" data-sc-on="input->onInput" />
  <p>Hello, <strong data-sc-bind="text=name">Ada</strong>!</p>
</section>
```

```js
import { createApp, defineComponent, prop, signal } from 'scionjs';

const Greeter = defineComponent({
  name: 'greeter',
  props: { defaultName: prop.string({ default: 'World' }) },
  setup({ props }) {
    const name = signal(props.defaultName);
    return {
      state: { name },
      actions: {
        onInput(ev) {
          name.value = ev.currentTarget.value;
        },
      },
    };
  },
});

createApp({ components: [Greeter] }).start();
```

---

## Chapter 2: Keyed `<template>` Lists & Twig SSR Adoption

Never build `<li>` strings in JavaScript. Put the blueprint in a `<template>` element. If your server (Symfony Twig, Blade, Rails, Go) already rendered initial rows, add `data-sc-item-key="{{ item.id }}"` so ScionJS adopts them in place with zero flicker:

```twig
<ul data-sc-list="tasks" data-sc-key="id">
  {% for task in tasks %}
    <li data-sc-item-key="{{ task.id }}">
      <span data-sc-bind="text=item.title">{{ task.title }}</span>
      <button type="button" data-sc-on="click->toggle">Toggle</button>
    </li>
  {% endfor %}

  <template>
    <li>
      <span data-sc-bind="text=item.title"></span>
      <button type="button" data-sc-on="click->toggle">Toggle</button>
    </li>
  </template>
</ul>
```

Inside any list item action, `payload` automatically provides `{ el, args, item, key, index }`.

---

## Chapter 3: Built-In Async & Cancellation (`ctx.task`)

Every async task manages its own `AbortController` and exposes fine-grained signals (`status`, `pending`, `data`, `error`, `runCount`, `abortedCount`):

```js
const search = ctx.task(
  async (signal, query) => {
    const res = await fetch(`/search?q=${encodeURIComponent(query)}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
  { mode: 'latest', debounce: 200, initialData: [] }
);
```

Choose the right concurrency mode per workflow:
- `'latest'` (default): Search, filters, tab fetches (aborts stale requests).
- `'drop'`: Form submits, payments, kiln/escrow locks (ignores double-clicks while pending).
- `'enqueue'`: Sequential mutations, darkroom bath stages, autosave queues (FIFO order).
- `'parallel'`: Independent concurrent operations.

---

## Chapter 4: Native Fragment Swaps (`MutationObserver`)

ScionJS watches your document with one lightweight `MutationObserver` scoped to `childList` and `data-sc`. Whenever Turbo Frames, Turbo Streams, HTMX, or `el.replaceChildren()` swaps markup:
1. Removed `[data-sc]` islands immediately abort `ctx.abortSignal`, cancelling in-flight fetches, timers, and listeners.
2. Incoming `[data-sc]` islands validate contracts and bind to existing DOM automatically.
3. Inner partials swapped inside a mounted component's donut scope bind directly to the ancestor's live state.

---

## Chapter 5: Strict TypeScript & Runtime Introspection

ScionJS ships strict zero-`any` `.d.ts` declarations. `prop.enum(['a', 'b'])`, `refs: { modal: { tag: 'dialog' } }`, `events: { saved: event<{ id: string }>() }`, and `ctx.task(...)` infer exact types automatically.

At runtime, call `app.inspect()` for a deterministic JSON graph of all live components, signal values, active tasks, list keys, and diagnostics. In CI or agent workflows, run `npx scion check --strict --json`.
