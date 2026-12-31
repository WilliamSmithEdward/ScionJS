# ScionJS

[![CI](https://github.com/WilliamSmithEdward/ScionJS/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/WilliamSmithEdward/ScionJS/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

**Zero-build, HTML-first reactive DOM framework.**

ScionJS is a love letter to Symfony, Twig, Stimulus, and the native HTML platform that stays 100% backend- and CSS-agnostic. A *scion* is a living shoot grafted onto an existing rootstock: it never replaces your HTML tree or takes over your styling.

- **HTML owns the structure:** Server templates (Twig, Blade, ERB, Go, Django) or plain HTML own all markup, including `<template>` list blueprints and empty states.
- **CSS owns the presentation:** Plain CSS, CSS Modules, or [StarfallCSS](https://github.com/WilliamSmithEdward/StarfallCSS) own layout, themes, and motion. ScionJS never touches `element.style`.
- **JavaScript owns state-to-DOM sync:** Fine-grained reactive bindings, keyed `<template>` reconciliation, cancellable async tasks, and native `MutationObserver` fragment swaps.

- **[Live Interactive 8-Proof Framework Showcase](https://williamsmithedward.github.io/ScionJS/)**
- **[Step-by-Step Walkthrough (`Tutorial.md`)](./Tutorial.md)**
- **[AI Coding Agent Guide (`AgentImplementation.md`)](./AgentImplementation.md)**

---

## Core Capabilities & Restraints

| What ScionJS Gives You | What ScionJS Refuses To Do |
| --- | --- |
| Fine-grained reactive bindings on existing DOM (`signal`, `computed`, `effect`) | No Virtual DOM or full subtree re-rendering |
| Keyed `<template>` list reconciliation (LIS minimal moves + Twig/SSR adoption) | No client-side HTML/JSX generation or `innerHTML` sinks |
| Built-in async & cancellation lifecycle (`latest`, `drop`, `enqueue`, `parallel`) | No CSS-in-JS or inline `element.style` manipulation |
| Native `MutationObserver` fragment swaps (Turbo, HTMX, `replaceChildren`) | No global ambient store or magic document-wide reactivity |
| Explicit typed component contracts (`props`, `refs`, `events`, `state`, `actions`) | No proprietary router, bundler, or SPA lock-in |
| Zero-build native ESM + 100% strict TypeScript `.d.ts` inference | Readable in one sitting (8 zero-dependency ESM modules) |

---

## Quick Start (Zero-Build Native ESM)

No bundler, no JSX, no hydration step. Drop straight into plain HTML or Symfony AssetMapper:

```html
<script type="importmap">
  {
    "imports": {
      "scionjs": "./node_modules/scionjs/src/index.js"
    }
  }
</script>

<section data-sc="counter-box" data-sc-prop-initial="2" data-sc-prop-step="1">
  <output data-sc-ref="readout" data-sc-bind="text=label">2 items</output>
  <button type="button" data-sc-on="click->increment" data-sc-bind="aria.pressed=isHigh">
    +1
  </button>
</section>

<script type="module">
  import { computed, createApp, defineComponent, prop, signal } from 'scionjs';

  const CounterBox = defineComponent({
    name: 'counter-box',
    props: {
      initial: prop.number({ default: 0 }),
      step: prop.number({ default: 1 }),
    },
    refs: {
      readout: { tag: 'output' },
    },
    setup({ props }) {
      const count = signal(props.initial);
      const isHigh = computed(() => count.value >= 5);
      const label = computed(() => `${count.value} item${count.value === 1 ? '' : 's'}`);

      return {
        state: { count, isHigh, label },
        actions: {
          increment() {
            count.update((n) => n + props.step);
          },
        },
      };
    },
  });

  createApp({ components: [CounterBox] }).start();
</script>
```

---

## The 6-Attribute HTML Surface

1. **`data-sc="<name>"`**: Mounts a donut-scoped component island (stops at nested `[data-sc]` boundaries).
2. **`data-sc-prop-<name>="..."`** (or `<script type="application/json" data-sc-props>`): Typed props parsed and validated on connect.
3. **`data-sc-bind="<target>=<path>; ..."`**: Fine-grained reactive bindings using static dotted paths and optional `!` negation (no `eval`).
   - `text=<path>` -> `el.textContent`
   - `value=<path>` -> form control `.value` / `.checked` (preserves caret when unchanged)
   - `show=<path>` -> `el.hidden = !Boolean(val)`
   - `attr.<name>=<path>` -> HTML/SVG attribute (`style` and `on*` rejected with `SC007`)
   - `aria.<name>=<path>` -> ARIA attribute (`boolean` -> `"true"` / `"false"`)
   - `class.<name>=<path>` -> `el.classList.toggle(...)`
   - `token.<attr>.<name>=<path>` -> toggles whitespace-delimited token inside any attribute (such as `data-sf`, `class`, `part`)
   - `prop.<name>=<path>` -> safe non-sink DOM property (`innerHTML`, `outerHTML`, `srcdoc`, `style` rejected with `SC007`)
4. **`data-sc-on="<event>[.mod]-><action>"`** (+ optional `data-sc-arg-<key>`): Declarative event wiring (`prevent`, `stop`, `self`, `once`, key filters such as `keydown.enter.prevent->submit`).
5. **`data-sc-ref="<name>"`**: Contract-declared DOM reference validated by tag name on connect and inferred automatically via `HTMLElementTagNameMap` in TypeScript.
6. **`data-sc-list="<path>"` + `data-sc-key="<keyField>"`**: Keyed `<template>` list reconciliation with LIS minimal DOM moves and in-place SSR adoption of existing `[data-sc-item-key]` children.

---

## Built-In Async & Cancellation Lifecycle

```js
const search = ctx.task(
  async (signal, query) => {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
  { mode: 'latest', debounce: 200, initialData: [], keepPrevious: true }
);
```

- Concurrency modes: `'latest'` (abort previous), `'drop'` (ignore while busy), `'enqueue'` (FIFO sequential queue), `'parallel'`.
- Bind directly in HTML: `aria.busy=search.pending`, `text=search.status`, `data-sc-list="search.data"`.
- Automatic cancellation: when a fragment is swapped out, ScionJS's `MutationObserver` aborts `ctx.abortSignal` and cancels every active task, timer, and listener.

---

## StarfallCSS Compatibility (Zero Coupling)

ScionJS has zero imports or special cases referencing [StarfallCSS](https://github.com/WilliamSmithEdward/StarfallCSS), yet pairs natively:

- `aria.busy`, `aria.pressed`, `aria.selected`, `aria.expanded`, `aria.invalid` trigger StarfallCSS's auto-states directly.
- `attr.data-state` and `attr.data-theme` drive StarfallCSS `@state` and `@theme` blocks.
- `token.data-sf.<variant>` toggles StarfallCSS `@variant` tokens in place while preserving static tokens and `|` separators.
- `<template>` items carry standard `data-sf="..."` attributes scanned natively by StarfallCSS's static extractor.

---

## Readable in One Sitting

Every core module in `src/` is zero-dependency native ESM:

| File | Responsibility |
| --- | --- |
| [`src/index.js`](./src/index.js) | Public ESM exports |
| [`src/reactivity.js`](./src/reactivity.js) | Glitch-free push-pull `signal`, `computed`, `effect`, `batch`, `flush` |
| [`src/contract.js`](./src/contract.js) | `defineComponent`, `prop.*` validators, `event`, ref checks |
| [`src/task.js`](./src/task.js) | `createTask` async concurrency (`latest`, `drop`, `enqueue`, `parallel`) & `sleep` |
| [`src/bindings.js`](./src/bindings.js) | Static path parser, fine-grained DOM binding applier, sink guard (`SC007`) |
| [`src/list.js`](./src/list.js) | Keyed `<template>` LIS reconciliation & SSR `[data-sc-item-key]` adoption |
| [`src/runtime.js`](./src/runtime.js) | `createApp`, donut scoping, `MutationObserver` fragment swaps, `Symbol.dispose` |
| [`src/inspect.js`](./src/inspect.js) | `app.inspect()`, `app.getTrace()`, diagnostics (`SC001`..`SC010`), Levenshtein hints |
| [`src/types.d.ts`](./src/types.d.ts) | Strict zero-`any` TypeScript declarations |

---

## AI-Agent Introspection & CLI

```bash
# Static cross-check of HTML/Twig/Blade templates against JS/TS contracts + sink guard
npx scion check --strict --json

# Compact single-line-per-component summary for AI context windows
npx scion context --compact

# Full static component contract catalog
npx scion inspect --json
```

At runtime, call `app.inspect()` to obtain a deterministic JSON snapshot of all contracts, mounted instances, live signal values, task statuses, list keys, and diagnostics.

---

## Running Locally

```bash
npm install
npm test            # Vitest unit, integration, and CLI tests
npm run typecheck   # Strict TypeScript + type-level inference tests
npm run lint        # ESLint (including innerHTML and inline .style bans)
npm run check:scion # Static contract verification across all demo apps
npm run check:starfall # StarfallCSS template and WCAG AA contrast verification
npm run dev         # Start interactive 8-proof framework showcase
npm run build       # Build GitHub Pages static demo site to dist/
```
