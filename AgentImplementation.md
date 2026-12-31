# ScionJS: Agent Implementation Guide

This specification is written for AI coding agents authoring, auditing, or migrating web interfaces with **ScionJS**. Follow these invariants and commands for zero-shot accuracy.

---

## 1. Non-Negotiable Invariants

1. **HTML owns structure:** Never build HTML strings, JSX, or DOM markup trees in JavaScript. Never use `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`. All dynamic list items come from cloning `<template>` elements owned by HTML.
2. **CSS owns presentation:** Never write CSS-in-JS or touch `element.style.*` / `attr.style` / `prop.style`. Drive visual states through semantic attributes (`aria-*`, `data-state`, `data-theme`, `hidden`, `class.*`, or `token.<attr>.<name>` for token attributes like StarfallCSS `data-sf`).
3. **No global ambient store:** State lives inside each mounted `[data-sc]` component instance created by `setup(ctx)`. Coordinate across components via bubbling `CustomEvent`s (`ctx.emit(...)` + `data-sc-on="event-name->handler"`).
4. **No expression evaluator in HTML:** `data-sc-bind` accepts ONLY static dotted paths (e.g., `search.pending`, `item.title`, `!canSubmit`). Move all formatting, arithmetic, and conditionals into JS `computed(...)`.
5. **Donut scoping:** A `[data-sc]` component owns all descendants until any nested `[data-sc]` element. Never reach across component boundaries with `document.querySelector`.

---

## 2. Exact HTML Grammar (6 Attributes)

| Attribute | Syntax | Semantics |
| --- | --- | --- |
| `data-sc` | `data-sc="kebab-name"` | Mounts component registered via `defineComponent({ name })` |
| `data-sc-prop-*` | `data-sc-prop-max-items="10"` | Typed prop input (kebab-case maps to camelCase). For objects/arrays, place `<script type="application/json" data-sc-props>{...}</script>` as a direct child. |
| `data-sc-bind` | `target=path; target2=!path2` | Targets: `text`, `value`, `show`, `attr.<name>`, `aria.<name>`, `class.<name>`, `token.<attr>.<tok>`, `prop.<name>` |
| `data-sc-on` | `event[.mod]->action` | Modifiers: `.prevent`, `.stop`, `.self`, `.once`, `.enter`, `.escape`, `.space`, `.tab`, `.arrowup`, `.arrowdown`. Optional `data-sc-arg-<key>` payloads passed in `payload.args`. |
| `data-sc-ref` | `data-sc-ref="modal"` | Matches `refs` contract (`{ tag: 'dialog', optional?: true }`). |
| `data-sc-list` + `data-sc-key` | `data-sc-list="rows" data-sc-key="id"` | Direct `<template>` child with exactly 1 root element. Inside `<template>`, bind `item.<field>`, `$index`, `$key`, or parent state. Pre-rendered SSR items with `data-sc-item-key="<id>"` are adopted in place. |

---

## 3. Component Contract Blueprint (JS & Strict TypeScript)

```ts
import { computed, defineComponent, event, prop, signal } from 'scionjs';

export const TaskSearch = defineComponent({
  name: 'task-search',
  props: {
    endpoint: prop.string(),
    limit: prop.number({ default: 20 }),
    mode: prop.enum(['compact', 'full'], { default: 'full' }),
  },
  refs: {
    input: { tag: 'input' },
    dialog: { tag: 'dialog', optional: true },
  },
  events: {
    picked: event<{ id: string }>(),
  },
  setup({ props, refs, task, emit, on, sleep }) {
    const query = signal('');

    const search = task(
      async (sig, q: string) => {
        await sleep(150, sig);
        const res = await fetch(`${props.endpoint}?q=${encodeURIComponent(q)}&limit=${props.limit}`, {
          signal: sig,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as Array<{ id: string; title: string }>;
      },
      { mode: 'latest', debounce: 200, initialData: [] }
    );

    const isEmpty = computed(() => !search.pending.value && search.data.value.length === 0);

    on(window, 'keydown', (ev) => {
      if (ev.key === '/' && document.activeElement !== refs.input) {
        ev.preventDefault();
        refs.input.focus();
      }
    });

    return {
      state: { query, search, isEmpty },
      actions: {
        onInput(ev) {
          query.value = (ev.currentTarget as HTMLInputElement).value;
          void search.run(query.value);
        },
        pick(_ev, { key }) {
          if (key) emit('picked', { id: key });
        },
      },
    };
  },
});
```

---

## 4. Diagnostic Code Reference (`SC001` to `SC010`)

| Code | Meaning | Fix |
| --- | --- | --- |
| `SC001` | Unknown component in `data-sc` | Register component in `createApp({ components })` or fix typo |
| `SC002` | Missing required prop or invalid prop value | Add `data-sc-prop-*` / `<script data-sc-props>` or fix type |
| `SC003` | Unknown prop supplied | Remove extra `data-sc-prop-*` or declare it in `props` |
| `SC004` | Missing required ref, undeclared ref, or tag mismatch | Match `data-sc-ref` name and HTML tag to `refs` contract |
| `SC005` | Unknown state key in `data-sc-bind` or `data-sc-list` | Return key from `setup().state` or fix typo |
| `SC006` | Unknown action in `data-sc-on` (or undeclared emitted event) | Return handler from `setup().actions` or declare in `events` |
| `SC007` | Forbidden HTML sink or inline style binding (`innerHTML`, `style`, `on*`) | Use `<template>`, `text=`, `aria.*`, `data-state`, or `token.*.*` |
| `SC008` | Invalid `data-sc-list` (missing `data-sc-key` or `<template>` != 1 root) | Add `data-sc-key` and ensure direct `<template>` has 1 root element |
| `SC009` | Duplicate key in keyed list | Ensure every item in list array has a unique key value |
| `SC010` | Malformed `data-sc-bind` or `data-sc-on` syntax | Use `target=path` and `event[.mod]->action` |

---

## 5. Pairing with StarfallCSS

- Toggle StarfallCSS `@variant` tokens without clobbering pipes (`|`):
  `data-sc-bind="token.data-sf.featured=isFeatured"`
- Drive StarfallCSS `@state` selectors via semantic attributes:
  `data-sc-bind="aria.busy=save.pending; aria.pressed=active; aria.selected=selected; attr.data-state=status"`
- Drive StarfallCSS `@theme` switching via `data-theme`:
  `data-sc-bind="attr.data-theme=theme"`

---

## 6. Agent Self-Verification Loop

Run after every edit before reporting completion:

```bash
# 1. Inspect project contracts in minimal token budget
npx scion context --compact

# 2. Cross-check all HTML/Twig/Blade files against JS/TS contracts + sink guard
npx scion check --strict --json

# 3. Verify strict TypeScript & tests
npm run typecheck
npm test
```

At runtime in browser tests or DevTools, assert `app.inspect().stats.diagnosticCount === 0`.
