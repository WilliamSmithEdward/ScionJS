import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computed,
  createApp,
  defineComponent,
  event,
  flush,
  prop,
  signal,
  type ScionDiagnostic,
} from 'scionjs';

describe('ScionJS contracts, bindings, StarfallCSS token compat, and fragment swaps', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('binds fine-grained DOM state, ARIA, StarfallCSS data-sf tokens, events, and typed props', () => {
    const Counter = defineComponent({
      name: 'counter-box',
      props: {
        initial: prop.number({ default: 0 }),
        step: prop.number({ default: 1 }),
        label: prop.string({ default: 'Items' }),
      },
      refs: {
        output: { tag: 'output' },
      },
      events: {
        changed: event<{ count: number }>(),
      },
      setup({ props, emit }) {
        const count = signal(props.initial);
        const isHigh = computed(() => count.value >= 3);
        return {
          state: { count, isHigh, label: props.label },
          actions: {
            inc() {
              count.update((n) => n + props.step);
              emit('changed', { count: count.value });
            },
          },
        };
      },
    });

    const root = document.createElement('div');
    const host = document.createElement('section');
    host.setAttribute('data-sc', 'counter-box');
    host.setAttribute('data-sc-prop-initial', '2');
    host.setAttribute('data-sc-prop-step', '1');
    host.setAttribute('data-sf', 'card | pad:4');
    host.setAttribute('data-sc-bind', 'token.data-sf.featured=isHigh; aria.live=label');

    const out = document.createElement('output');
    out.setAttribute('data-sc-ref', 'output');
    out.setAttribute('data-sc-bind', 'text=count');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-sc-on', 'click->inc');
    btn.setAttribute('data-sc-bind', 'aria.pressed=isHigh; show=count');

    host.append(out, btn);
    root.append(host);
    document.body.append(root);

    const emitted: number[] = [];
    root.addEventListener('changed', (ev) => {
      emitted.push((ev as CustomEvent<{ count: number }>).detail.count);
    });

    const diags: ScionDiagnostic[] = [];
    const app = createApp({
      components: [Counter],
      root,
      onDiagnostic: (d) => diags.push(d),
    }).start();

    expect(diags).toEqual([]);
    expect(out.textContent).toBe('2');
    expect(host.getAttribute('data-sf')).toBe('card | pad:4');
    expect(btn.getAttribute('aria-pressed')).toBe('false');

    btn.click();
    flush();

    expect(out.textContent).toBe('3');
    expect(host.getAttribute('data-sf')).toBe('card | pad:4 featured');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(emitted).toEqual([3]);

    const snapshot = app.inspect();
    expect(snapshot.stats.mountedInstances).toBe(1);
    expect(snapshot.instances[0]?.state.count).toBe(3);
    expect(snapshot.instances[0]?.refs.output).toBe('output[data-sc-ref="output"]');

    app.stop();
  });

  it('enforces donut boundaries and handles MutationObserver fragment swaps (outer and inner)', async () => {
    const disconnected = vi.fn();

    const Parent = defineComponent({
      name: 'parent-island',
      setup() {
        const title = signal('Initial');
        return {
          state: { title },
          actions: {
            rename() {
              title.value = 'Renamed';
            },
          },
          onDisconnect: disconnected,
        };
      },
    });

    const Child = defineComponent({
      name: 'child-island',
      setup() {
        const title = signal('ChildTitle');
        return {
          state: { title },
          actions: {},
        };
      },
    });

    const root = document.createElement('div');
    const parentEl = document.createElement('div');
    parentEl.setAttribute('data-sc', 'parent-island');

    const parentHeading = document.createElement('h2');
    parentHeading.setAttribute('data-sc-bind', 'text=title');

    const swapSlot = document.createElement('div');

    const childEl = document.createElement('div');
    childEl.setAttribute('data-sc', 'child-island');
    const childSpan = document.createElement('span');
    childSpan.setAttribute('data-sc-bind', 'text=title');
    childEl.append(childSpan);

    parentEl.append(parentHeading, swapSlot, childEl);
    root.append(parentEl);
    document.body.append(root);

    const app = createApp({ components: [Parent, Child], root }).start();
    expect(parentHeading.textContent).toBe('Initial');
    expect(childSpan.textContent).toBe('ChildTitle');

    // Swap a new inner DOM fragment into the active parent island
    const swappedNote = document.createElement('p');
    swappedNote.setAttribute('data-sc-bind', 'text=title');
    const swappedBtn = document.createElement('button');
    swappedBtn.setAttribute('data-sc-on', 'click->rename');
    swapSlot.replaceChildren(swappedNote, swappedBtn);

    await new Promise((r) => setTimeout(r, 0));
    expect(swappedNote.textContent).toBe('Initial');

    swappedBtn.click();
    flush();
    expect(parentHeading.textContent).toBe('Renamed');
    expect(swappedNote.textContent).toBe('Renamed');
    expect(childSpan.textContent).toBe('ChildTitle');

    // Replace the entire parent island with a brand-new fragment
    const replacement = document.createElement('div');
    replacement.setAttribute('data-sc', 'parent-island');
    const newH2 = document.createElement('h2');
    newH2.setAttribute('data-sc-bind', 'text=title');
    replacement.append(newH2);
    root.replaceChildren(replacement);

    await new Promise((r) => setTimeout(r, 0));
    expect(disconnected).toHaveBeenCalledTimes(1);
    expect(newH2.textContent).toBe('Initial');

    app.stop();
  });

  it('blocks forbidden innerHTML and inline style sinks with SC007 and flags typos', () => {
    const Demo = defineComponent({
      name: 'demo-box',
      props: {
        mode: prop.enum(['a', 'b'], { default: 'a' }),
      },
      setup() {
        const value = signal('hello');
        return {
          state: { value },
          actions: { save() {} },
        };
      },
    });

    const root = document.createElement('div');
    const el = document.createElement('div');
    el.setAttribute('data-sc', 'demo-box');
    el.setAttribute('data-sc-prop-mod', 'a');
    el.setAttribute(
      'data-sc-bind',
      'prop.innerHTML=value; attr.style=value; text=valu'
    );
    el.setAttribute('data-sc-on', 'click->sav');
    root.append(el);
    document.body.append(root);

    const diags: ScionDiagnostic[] = [];
    const app = createApp({
      components: [Demo],
      root,
      onDiagnostic: (d) => diags.push(d),
    }).start();

    const codes = diags.map((d) => d.code);
    expect(codes).toContain('SC003');
    expect(codes).toContain('SC007');
    expect(codes).toContain('SC005');
    expect(codes).toContain('SC006');
    expect(diags.find((d) => d.code === 'SC005')?.suggestion).toContain('value');
    expect(diags.find((d) => d.code === 'SC006')?.suggestion).toContain('save');

    app.stop();
  });

  it('synchronously mounts nested [data-sc] islands cloned inside a parent setup()', () => {
    const Inner = defineComponent({
      name: 'sync-inner',
      setup() {
        const temp = signal('284 °C');
        return { state: { temp }, actions: {} };
      },
    });

    const Outer = defineComponent({
      name: 'sync-outer',
      refs: {
        host: { tag: 'div' },
        tpl: { tag: 'template' },
      },
      setup({ refs }) {
        refs.host.replaceChildren(refs.tpl.content.cloneNode(true));
        return { state: {}, actions: {} };
      },
    });

    const root = document.createElement('div');
    const outer = document.createElement('div');
    outer.setAttribute('data-sc', 'sync-outer');
    const host = document.createElement('div');
    host.setAttribute('data-sc-ref', 'host');
    const tpl = document.createElement('template');
    tpl.setAttribute('data-sc-ref', 'tpl');
    const inner = document.createElement('div');
    inner.setAttribute('data-sc', 'sync-inner');
    const span = document.createElement('span');
    span.setAttribute('data-sc-bind', 'text=temp');
    inner.append(span);
    tpl.content.append(inner);
    outer.append(host, tpl);
    root.append(outer);
    document.body.append(root);

    const app = createApp({ components: [Outer, Inner], root }).start();
    expect(host.querySelector('span')?.textContent).toBe('284 °C');
    app.stop();
  });

  it('toggles the hidden attribute cleanly with show= on SVG elements', () => {
    const visible = signal(false);
    const SvgToggle = defineComponent({
      name: 'svg-toggle',
      setup() {
        return { state: { visible }, actions: {} };
      },
    });

    const root = document.createElement('div');
    const host = document.createElement('div');
    host.setAttribute('data-sc', 'svg-toggle');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('data-sc-bind', 'show=visible');
    host.append(svg);
    root.append(host);
    document.body.append(root);

    const app = createApp({ components: [SvgToggle], root }).start();
    expect(svg.hasAttribute('hidden')).toBe(true);

    visible.value = true;
    flush();
    expect(svg.hasAttribute('hidden')).toBe(false);

    app.stop();
  });
});
