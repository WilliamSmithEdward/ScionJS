import '../styles/scion-site.sf.css';
import { batch, computed, createApp, defineComponent, event, prop, signal } from 'scionjs';
import { createInspectorComponent } from '../shared/inspector.js';

let appRef = null;

/* Shared signals strictly for observability mirrors (DOM node creation count & swap audit log) */
let nodeStampCounter = 0;
const totalClonedNodes = signal(0);
let swapAuditSeq = 0;
const swapAuditLog = signal([]);

function pushSwapAudit(eventKind, message) {
  swapAuditSeq += 1;
  swapAuditLog.update((prev) =>
    [{ id: `sw-${swapAuditSeq}`, kind: eventKind, message }, ...prev].slice(0, 8)
  );
}

const STACK_SNIPPETS = {
  importmap: {
    filename: 'index.html (Zero-Build Native ESM Import Map)',
    code: `<script type="importmap">
  { "imports": { "scionjs": "https://esm.sh/scionjs" } }
</script>

<section data-sc="counter" data-sc-prop-initial="1">
  <output data-sc-bind="text=count">1</output>
  <button type="button" data-sc-on="click->inc">+1</button>
</section>

<script type="module">
  import { createApp, defineComponent, prop, signal } from 'scionjs';

  const Counter = defineComponent({
    name: 'counter',
    props: { initial: prop.number({ default: 0 }) },
    setup({ props }) {
      const count = signal(props.initial);
      return {
        state: { count },
        actions: { inc() { count.value += 1; } },
      };
    },
  });

  createApp({ components: [Counter] }).start();
</script>`,
  },
  symfony: {
    filename: 'templates/orders/index.html.twig (Symfony AssetMapper + Twig SSR Adoption)',
    code: `{# php bin/console importmap:require scionjs #}
<section data-sc="order-board" data-sc-prop-endpoint="{{ path('api_orders') }}">
  <script type="application/json" data-sc-props>
    {{ { initialOrders: orders }|json_encode|raw }}
  </script>

  <ul data-sc-list="orders" data-sc-key="id">
    {# Existing Twig SSR rows are adopted in-place with zero flicker #}
    {% for order in orders %}
      <li data-sc-item-key="{{ order.id }}" data-sf="proof-well">
        <span data-sc-bind="text=item.reference">{{ order.reference }}</span>
        <span data-sc-bind="text=item.status">{{ order.status }}</span>
      </li>
    {% endfor %}

    <template>
      <li data-sf="proof-well">
        <span data-sc-bind="text=item.reference"></span>
        <span data-sc-bind="text=item.status"></span>
      </li>
    </template>
  </ul>
</section>`,
  },
  fragments: {
    filename: 'Turbo Frames / HTMX / Native Fragment Swaps',
    code: `<!-- ScionJS watches the document with one MutationObserver.
     When Turbo, HTMX, or replaceChildren() swaps HTML:
     1. Removed [data-sc] islands disconnect and abort active tasks.
     2. Incoming [data-sc] islands validate contracts and mount.
     3. Inner partial swaps rebind cleanly to live ancestor state. -->

<turbo-frame id="shipment-panel" src="/shipments/42">
  <article data-sc="shipment-tracker" data-sc-prop-code="SHP-42">
    <span data-sc-bind="text=poll.status; attr.data-state=poll.status">idle</span>
    <button type="button" data-sc-bind="aria.busy=poll.pending" data-sc-on="click->refresh">
      Refresh ETA
    </button>
  </article>
</turbo-frame>`,
  },
  starfall: {
    filename: 'StarfallCSS + ScionJS (Agnostic Pairing, Zero Inline Styles)',
    code: `<!-- HTML owns structure. StarfallCSS (data-sf) owns presentation.
     ScionJS (data-sc-*) owns state-to-DOM sync with zero inline styles. -->

<article
  data-sc="deploy-card"
  data-sf="proof-card | p:5"
  data-sc-bind="token.data-sf.featured=isPromoted; aria.busy=deploy.pending"
>
  <button
    type="button"
    data-sf="graft-btn solid"
    data-sc-bind="aria.busy=deploy.pending; attr.disabled=deploy.pending"
    data-sc-on="click->triggerDeploy"
  >
    Deploy Release
  </button>
</article>`,
  },
  cli: {
    filename: 'npx scion check --strict --json && npx scion context --compact',
    code: `$ npx scion check --strict --json
{
  "ok": true,
  "filesScanned": 3,
  "componentsFound": 16,
  "errors": 0,
  "warnings": 0,
  "diagnostics": []
}

$ npx scion context --compact
# ScionJS v0.1.0 Project Context
HTML surface: data-sc | data-sc-prop-* | data-sc-bind | data-sc-on | data-sc-ref | data-sc-list + data-sc-key
- proof-signals | refs:[stage<div>] | state:[specimen, qty, featured, ...] | actions:[onName, inc, dec, toggleFeatured, batchUpdate]
- proof-async   | state:[activeMode, activeStatus, waterfall, ...]        | actions:[setMode, fireOne, fireBurst, fireError, cancelActive]`,
  },
};

/* -------------------------------------------------------------------------- */
/* Chrome & Live Page Telemetry                                               */
/* -------------------------------------------------------------------------- */
const SiteChrome = defineComponent({
  name: 'site-chrome',
  setup({ sleep }) {
    const theme = signal('light');
    const copyText = signal('npm install scionjs');
    const isDark = computed(() => theme.value === 'dark');
    const themeLabel = computed(() => (isDark.value ? 'Dark' : 'Light'));

    return {
      state: { isDark, themeLabel, copyText },
      actions: {
        toggleTheme() {
          theme.value = theme.value === 'light' ? 'dark' : 'light';
          document.documentElement.setAttribute('data-theme', theme.value);
        },
        async copyInstall() {
          try {
            await navigator.clipboard.writeText('npm install scionjs');
            copyText.value = 'Copied: npm install scionjs';
            await sleep(1600);
            copyText.value = 'npm install scionjs';
          } catch {
            copyText.value = 'npm install scionjs';
          }
        },
      },
    };
  },
});

const HeroTelemetry = defineComponent({
  name: 'hero-telemetry',
  setup() {
    const contracts = signal('--');
    const mounted = signal('--');
    const bindings = signal('--');
    const diagnostics = signal('0 errors');

    const sync = () => {
      if (!appRef) return;
      const snap = appRef.inspect();
      contracts.value = String(snap.stats.registeredComponents);
      mounted.value = String(snap.stats.mountedInstances);
      bindings.value = String(snap.instances.reduce((sum, i) => sum + i.bindingsCount, 0));
      diagnostics.value =
        snap.stats.diagnosticCount === 0
          ? '0 errors'
          : `${snap.stats.diagnosticCount} issue(s)`;
    };

    queueMicrotask(sync);

    return {
      state: { contracts, mounted, bindings, diagnostics },
      actions: {
        refresh() {
          sync();
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 01: Fine-Grained Surgical DOM Updates (External MutationObserver)    */
/* -------------------------------------------------------------------------- */
const ProofSignals = defineComponent({
  name: 'proof-signals',
  refs: {
    stage: { tag: 'article' },
  },
  setup({ refs }) {
    const specimen = signal('Olea europaea');
    const qty = signal(4);
    const featured = signal(false);

    const summary = computed(() => `${specimen.value || 'Unnamed'} × ${qty.value} cuttings`);
    const tierBadge = computed(() => (featured.value ? 'Featured (@variant)' : 'Standard'));

    const textMutations = signal(0);
    const attrMutations = signal(0);
    const parentRebuilds = signal(0);
    const lastMutation = signal('Interact on the left to observe exact DOM writes.');

    let mo = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver((records) => {
        for (const rec of records) {
          if (rec.type === 'childList') {
            textMutations.update((n) => n + 1);
            const targetTag = rec.target.tagName?.toLowerCase() ?? 'node';
            const bindAttr = rec.target.getAttribute?.('data-sc-bind') ?? '';
            lastMutation.value = `Text write on <${targetTag}> (${bindAttr || 'leaf'})`;
          } else if (rec.type === 'characterData') {
            textMutations.update((n) => n + 1);
            lastMutation.value = 'characterData write on leaf text node';
          } else if (rec.type === 'attributes') {
            attrMutations.update((n) => n + 1);
            const targetTag = rec.target.tagName?.toLowerCase() ?? 'node';
            lastMutation.value = `Attribute "${rec.attributeName}" updated on <${targetTag}>`;
          }
        }
      });
      mo.observe(refs.stage, {
        childList: true,
        characterData: true,
        attributes: true,
        subtree: true,
      });
    }

    return {
      state: {
        specimen,
        qty,
        featured,
        summary,
        tierBadge,
        textMutations,
        attrMutations,
        parentRebuilds,
        lastMutation,
      },
      actions: {
        onName(ev) {
          specimen.value = ev.currentTarget.value;
        },
        inc() {
          qty.update((n) => Math.min(32, n + 1));
        },
        dec() {
          qty.update((n) => Math.max(1, n - 1));
        },
        toggleFeatured() {
          featured.update((v) => !v);
        },
        batchUpdate() {
          batch(() => {
            qty.update((n) => n + 1);
            featured.update((v) => !v);
          });
        },
        resetCounters() {
          textMutations.value = 0;
          attrMutations.value = 0;
          lastMutation.value = 'Counters cleared.';
        },
      },
      onDisconnect() {
        mo?.disconnect();
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 02: Keyed <template> Reconciliation & Twig SSR Adoption              */
/* -------------------------------------------------------------------------- */
const NodeStamp = defineComponent({
  name: 'node-stamp',
  setup() {
    nodeStampCounter += 1;
    totalClonedNodes.value = nodeStampCounter;
    const stamp = signal(`DOM #${nodeStampCounter}`);
    return { state: { stamp }, actions: {} };
  },
});

const ProofLists = defineComponent({
  name: 'proof-lists',
  refs: {
    ssrList: { tag: 'ul' },
  },
  setup({ refs }) {
    let nextRowId = 5;
    const rows = signal([
      { id: 'k-1', label: 'Quercus suber', note: 'Type here, then click Reverse' },
      { id: 'k-2', label: 'Citrus bergamia', note: 'Focus survives LIS reorder' },
      { id: 'k-3', label: 'Ficus carica', note: 'Zero sibling DOM recreation' },
      { id: 'k-4', label: 'Laurus nobilis', note: 'Immutable DOM # stamp' },
    ]);

    let ssrSeq = 4;
    const preRenderedCount = refs.ssrList.querySelectorAll('[data-sc-item-key]').length;
    const ssrRows = signal([
      { id: 'ssr-1', title: 'Twig Pre-Rendered Row #1', origin: 'Adopted in-place (SSR)' },
      { id: 'ssr-2', title: 'Twig Pre-Rendered Row #2', origin: 'Adopted in-place (SSR)' },
      { id: 'ssr-3', title: 'Twig Pre-Rendered Row #3', origin: 'Adopted in-place (SSR)' },
    ]);

    const listStats = computed(
      () => `Rows: ${rows.value.length} · Total DOM Nodes Ever Cloned: ${totalClonedNodes.value}`
    );
    const ssrStats = computed(() => {
      const cloned = Math.max(0, ssrRows.value.length - preRenderedCount);
      return `Adopted SSR Nodes: ${preRenderedCount} · Cloned from <template>: ${cloned}`;
    });

    return {
      state: { rows, ssrRows, listStats, ssrStats },
      actions: {
        prependRow() {
          const id = `k-${nextRowId++}`;
          rows.update((list) => [
            { id, label: `Cultivar #${nextRowId - 1}`, note: 'Freshly cloned from <template>' },
            ...list,
          ]);
        },
        reverseRows() {
          rows.update((list) => [...list].reverse());
        },
        rotateRows() {
          rows.update((list) => (list.length > 1 ? [...list.slice(1), list[0]] : list));
        },
        moveUp(_ev, { key }) {
          rows.update((list) => {
            const i = list.findIndex((r) => r.id === key);
            if (i <= 0) return list;
            const copy = [...list];
            [copy[i - 1], copy[i]] = [copy[i], copy[i - 1]];
            return copy;
          });
        },
        editNote(ev, { key }) {
          const val = ev.currentTarget.value;
          rows.update((list) => list.map((r) => (r.id === key ? { ...r, note: val } : r)));
        },
        removeRow(_ev, { key }) {
          rows.update((list) => (list.length > 1 ? list.filter((r) => r.id !== key) : list));
        },
        appendSsrClientRow() {
          const id = `client-${ssrSeq++}`;
          ssrRows.update((list) => [
            ...list,
            { id, title: `Client Appended Row #${ssrSeq - 1}`, origin: 'Cloned from <template>' },
          ]);
        },
        reverseSsrRows() {
          ssrRows.update((list) => [...list].reverse());
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 03: Built-In Async & Cancellation Lifecycle Waterfall                */
/* -------------------------------------------------------------------------- */
const ProofAsync = defineComponent({
  name: 'proof-async',
  setup({ task, sleep }) {
    const mode = signal('latest');
    const outOfOrder = signal(true);
    const waterfall = signal([]);
    let reqSeq = 0;

    const logEntry = (id, label, state, durationLabel) => {
      waterfall.update((prev) => [{ id, label, state, durationLabel }, ...prev].slice(0, 7));
    };

    const setEntryState = (id, nextState) => {
      waterfall.update((prev) =>
        prev.map((row) => (row.id === id ? { ...row, state: nextState } : row))
      );
    };

    const buildTask = (taskMode) =>
      task(
        async (sig, { label, ms, shouldFail }) => {
          const id = `wf-${++reqSeq}`;
          logEntry(id, `${label} [${taskMode}]`, 'pending', `${ms}ms`);
          sig.addEventListener('abort', () => setEntryState(id, 'aborted'));
          await sleep(ms, sig);
          if (shouldFail) {
            setEntryState(id, 'rejected');
            throw new Error(`Simulated 503 on ${label}`);
          }
          setEntryState(id, 'resolved');
          return `Resolved ${label} (${ms}ms)`;
        },
        { mode: taskMode, initialData: 'Idle. Click Fire Request or Rapid Burst.' }
      );

    const tasksByMode = {
      latest: buildTask('latest'),
      drop: buildTask('drop'),
      enqueue: buildTask('enqueue'),
      parallel: buildTask('parallel'),
    };

    const activeTask = computed(() => tasksByMode[mode.value]);
    const activeStatus = computed(() => activeTask.value.status.value);
    const activePending = computed(() => activeTask.value.pending.value);
    const activeData = computed(() => activeTask.value.data.value);
    const activeError = computed(() => activeTask.value.error.value?.message ?? 'none');
    const activeCounters = computed(
      () =>
        `runs: ${activeTask.value.runCount.value} · aborted: ${activeTask.value.abortedCount.value}`
    );

    const isLatest = computed(() => mode.value === 'latest');
    const isDrop = computed(() => mode.value === 'drop');
    const isEnqueue = computed(() => mode.value === 'enqueue');
    const isParallel = computed(() => mode.value === 'parallel');
    const orderLabel = computed(() =>
      outOfOrder.value ? 'Out-of-Order: ON (Slow #1 -> Fast #2)' : 'Uniform Latency (550ms)'
    );

    const triggerRun = (label, ms, shouldFail = false) => {
      const t = activeTask.peek();
      if (mode.peek() === 'drop' && t.pending.peek()) {
        const id = `wf-${++reqSeq}`;
        logEntry(id, `${label} [drop]`, 'dropped', 'ignored');
      }
      void t.run({ label, ms, shouldFail });
    };

    return {
      state: {
        isLatest,
        isDrop,
        isEnqueue,
        isParallel,
        outOfOrder,
        orderLabel,
        activeStatus,
        activePending,
        activeData,
        activeError,
        activeCounters,
        waterfall,
      },
      actions: {
        setMode(_ev, { args }) {
          if (args.mode && Object.hasOwn(tasksByMode, args.mode)) {
            mode.value = args.mode;
          }
        },
        toggleOutOfOrder() {
          outOfOrder.update((v) => !v);
        },
        fireOne() {
          const ms = outOfOrder.peek() ? (reqSeq % 2 === 0 ? 1100 : 320) : 550;
          triggerRun(`Req #${reqSeq + 1}`, ms);
        },
        fireBurst() {
          const delays = outOfOrder.peek() ? [1200, 750, 280] : [500, 500, 500];
          delays.forEach((ms, idx) => {
            setTimeout(() => {
              triggerRun(`Burst ${idx + 1}`, ms);
            }, idx * 80);
          });
        },
        fireError() {
          triggerRun(`Err #${reqSeq + 1}`, 300, true);
        },
        cancelActive() {
          activeTask.peek().cancel();
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 04: Native Fragment Swaps (Outer Island + Inner Partial Swap)        */
/* -------------------------------------------------------------------------- */
const SwapCounter = defineComponent({
  name: 'swap-counter',
  setup() {
    const n = signal(1);
    pushSwapAudit('mount', 'Mounted [swap-counter] via MutationObserver');
    return {
      state: { n },
      actions: {
        inc() {
          n.update((v) => v + 1);
        },
      },
      onDisconnect() {
        pushSwapAudit('unmount', 'Disconnected [swap-counter] cleanly');
      },
    };
  },
});

const SwapInflight = defineComponent({
  name: 'swap-inflight',
  setup({ task, sleep }) {
    pushSwapAudit('mount', 'Mounted [swap-inflight] (start task, then swap away!)');
    const fetchJob = task(
      async (sig) => {
        sig.addEventListener('abort', () => {
          pushSwapAudit('abort', 'Auto-aborted in-flight task when [swap-inflight] disconnected!');
        });
        await sleep(2400, sig);
        pushSwapAudit('resolve', '[swap-inflight] 2.4s fetch resolved');
        return 'Completed 2.4s fetch';
      },
      { mode: 'latest', initialData: 'Idle. Start 2.4s fetch, then swap away mid-flight.' }
    );
    return {
      state: { fetchJob },
      actions: {
        startFetch() {
          void fetchJob.run();
        },
      },
      onDisconnect() {
        pushSwapAudit('unmount', 'Disconnected [swap-inflight] (AbortSignal fired)');
      },
    };
  },
});

const SwapCart = defineComponent({
  name: 'swap-cart',
  refs: {
    innerSlot: { tag: 'div' },
    tplCompact: { tag: 'template' },
    tplDetailed: { tag: 'template' },
  },
  setup({ refs }) {
    const qty = signal(2);
    const coupon = signal('SCION20');
    const layoutMode = signal('compact');
    const total = computed(() => `$${qty.value * 48}`);
    const isCompact = computed(() => layoutMode.value === 'compact');
    const isDetailed = computed(() => layoutMode.value === 'detailed');

    const swapInner = (nextMode, tpl) => {
      refs.innerSlot.replaceChildren(tpl.content.cloneNode(true));
      layoutMode.value = nextMode;
      pushSwapAudit('inner-swap', `Swapped inner partial -> ${nextMode} (client state preserved!)`);
    };

    swapInner('compact', refs.tplCompact);

    return {
      state: { qty, coupon, total, isCompact, isDetailed },
      actions: {
        incQty() {
          qty.update((n) => n + 1);
        },
        onCoupon(ev) {
          coupon.value = ev.currentTarget.value;
        },
        showCompact() {
          swapInner('compact', refs.tplCompact);
        },
        showDetailed() {
          swapInner('detailed', refs.tplDetailed);
        },
      },
    };
  },
});

const ProofSwaps = defineComponent({
  name: 'proof-swaps',
  refs: {
    outerHost: { tag: 'div' },
    tplCounter: { tag: 'template' },
    tplInflight: { tag: 'template' },
  },
  setup({ refs }) {
    const activeOuter = signal('none');

    const mountOuter = (name, tpl) => {
      refs.outerHost.replaceChildren(tpl.content.cloneNode(true));
      activeOuter.value = name;
    };

    return {
      state: { activeOuter, swapAuditLog },
      actions: {
        swapCounter() {
          mountOuter('swap-counter', refs.tplCounter);
        },
        swapInflight() {
          mountOuter('swap-inflight', refs.tplInflight);
        },
        clearOuter() {
          refs.outerHost.replaceChildren();
          activeOuter.value = 'none';
        },
        clearAudit() {
          swapAuditLog.value = [];
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 05: Typed Contracts & Fail-Loud Diagnostics (SC001 to SC010)         */
/* -------------------------------------------------------------------------- */
const SandboxWidget = defineComponent({
  name: 'sandbox-widget',
  props: {
    initial: prop.number(),
    tone: prop.enum(['sage', 'copper'], { default: 'sage' }),
  },
  refs: {
    readout: { tag: 'output' },
  },
  setup({ props }) {
    const count = signal(props.initial ?? 0);
    const items = signal([{ id: '1', name: 'Row' }]);
    return {
      state: { count, tone: props.tone, items },
      actions: {
        increment() {
          count.update((n) => n + 1);
        },
      },
    };
  },
});

const ProofContracts = defineComponent({
  name: 'proof-contracts',
  refs: {
    sandboxHost: { tag: 'div' },
    caseValid: { tag: 'template' },
    caseTypo: { tag: 'template' },
    caseAction: { tag: 'template' },
    casePropRef: { tag: 'template' },
    caseSink: { tag: 'template' },
    caseList: { tag: 'template' },
  },
  setup({ refs }) {
    const activeCase = signal('valid');
    const captured = signal([]);
    const shadowRoot = refs.sandboxHost.shadowRoot ?? refs.sandboxHost.attachShadow({ mode: 'open' });
    let sandboxApp = null;

    const runFixture = (name, tpl) => {
      sandboxApp?.stop();
      captured.value = [];
      shadowRoot.replaceChildren(tpl.content.cloneNode(true));
      const found = [];
      sandboxApp = createApp({
        components: [SandboxWidget],
        root: shadowRoot,
        strict: false,
        onDiagnostic(diag) {
          found.push({
            id: `dg-${found.length + 1}-${diag.code}`,
            code: diag.code,
            severity: diag.severity,
            message: diag.message,
            suggestion: diag.suggestion ?? 'Fix markup to satisfy declared component contract.',
          });
        },
      }).start();
      captured.value = found;
      activeCase.value = name;
    };

    const diagSummary = computed(() =>
      captured.value.length === 0
        ? '0 diagnostics · Contract satisfied cleanly'
        : `${captured.value.length} diagnostic(s) caught immediately on connect`
    );
    const hasNone = computed(() => captured.value.length === 0);

    runFixture('valid', refs.caseValid);

    return {
      state: { activeCase, captured, diagSummary, hasNone },
      actions: {
        runValid() {
          runFixture('valid', refs.caseValid);
        },
        runTypo() {
          runFixture('SC005 typo', refs.caseTypo);
        },
        runAction() {
          runFixture('SC006 action', refs.caseAction);
        },
        runPropRef() {
          runFixture('SC002 + SC004', refs.casePropRef);
        },
        runSink() {
          runFixture('SC007 forbidden sink', refs.caseSink);
        },
        runList() {
          runFixture('SC008 bad list', refs.caseList);
        },
      },
      onDisconnect() {
        sandboxApp?.stop();
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 06: Donut Scoping & Zero-Global-Store Composition                    */
/* -------------------------------------------------------------------------- */
const ProofParentIsland = defineComponent({
  name: 'proof-parent-island',
  setup() {
    const title = signal('Parent Island');
    const count = signal(10);
    const lastEvent = signal('No child events yet. Click Emit inside either child island.');

    return {
      state: { title, count, lastEvent },
      actions: {
        incParent() {
          count.update((n) => n + 1);
        },
        onChildPing(ev) {
          const d = ev.detail;
          lastEvent.value = `Received CustomEvent "child-ping" from ${d.from} (child count = ${d.count})`;
        },
      },
    };
  },
});

const ProofChildIsland = defineComponent({
  name: 'proof-child-island',
  props: {
    label: prop.string(),
    start: prop.number({ default: 1 }),
  },
  events: {
    'child-ping': event('Bubbles up to ancestor via standard DOM CustomEvent'),
  },
  setup({ props, emit }) {
    // Deliberately identical signal names ("title", "count") to prove donut scope isolation!
    const title = signal(props.label);
    const count = signal(props.start);

    return {
      state: { title, count },
      actions: {
        incChild() {
          count.update((n) => n + 1);
        },
        sendPing() {
          emit('child-ping', { from: props.label, count: count.peek() });
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 07: Agnostic CSS / StarfallCSS Pairing (Zero Inline Styles)          */
/* -------------------------------------------------------------------------- */
const ProofCssPairing = defineComponent({
  name: 'proof-css-pairing',
  refs: {
    targetCard: { tag: 'article' },
    sampleDialog: { tag: 'dialog' },
  },
  setup({ refs }) {
    const featured = signal(false);
    const busy = signal(false);
    const status = signal('idle');
    const progressPct = signal(64);

    const liveDataSf = signal('proof-card | col gap:3 p:5');
    const liveAriaBusy = computed(() => String(busy.value));
    const ringOffset = computed(() => String(Math.round(188.5 * (1 - progressPct.value / 100))));
    const pctLabel = computed(() => `${progressPct.value}%`);

    const syncRawAttr = () => {
      queueMicrotask(() => {
        liveDataSf.value = refs.targetCard.getAttribute('data-sf') ?? '';
      });
    };

    const STATUSES = ['idle', 'pending', 'resolved', 'aborted'];

    return {
      state: {
        featured,
        busy,
        status,
        progressPct,
        liveDataSf,
        liveAriaBusy,
        ringOffset,
        pctLabel,
      },
      actions: {
        toggleFeatured() {
          featured.update((v) => !v);
          syncRawAttr();
        },
        toggleBusy() {
          busy.update((v) => !v);
        },
        cycleStatus() {
          status.update((s) => STATUSES[(STATUSES.indexOf(s) + 1) % STATUSES.length]);
        },
        onProgress(ev) {
          progressPct.value = Number(ev.currentTarget.value);
        },
        openDialog() {
          if (!refs.sampleDialog.open) refs.sampleDialog.showModal();
        },
        closeDialog() {
          if (refs.sampleDialog.open) refs.sampleDialog.close();
        },
        backdropClose(ev) {
          if (ev.target === refs.sampleDialog) refs.sampleDialog.close();
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* PROOF 08: Live AI Causal Trace, app.inspect(), & Stack Integrations        */
/* -------------------------------------------------------------------------- */
const ProofAiConsole = defineComponent({
  name: 'proof-ai-console',
  setup() {
    const tracing = signal(true);
    const traceRows = signal([]);
    const snapshotText = signal(
      'Click "Capture Live app.inspect()" to view this page\'s live component & contract graph.'
    );
    const traceSummary = computed(() =>
      tracing.value ? `Streaming live (${traceRows.value.length} recent events)` : 'Paused'
    );
    const traceBtnLabel = computed(() => (tracing.value ? 'Pause Trace' : 'Resume Trace'));

    let unsub = null;
    queueMicrotask(() => {
      if (!appRef) return;
      unsub = appRef.onTrace((entry) => {
        if (!tracing.peek()) return;
        if (entry.component === 'proof-ai-console' || entry.kind === 'bind') return;
        const summary =
          entry.kind === 'action'
            ? `${entry.component}: ${entry.event}->${entry.action}`
            : entry.kind === 'task'
              ? `task(${entry.mode}) -> ${entry.phase}`
              : entry.kind === 'list'
                ? `${entry.component}: list(${entry.listPath}) = ${entry.count}`
                : `${entry.kind}: ${entry.component ?? ''}`;
        traceRows.update((prev) =>
          [{ id: `tr-${entry.seq}`, kind: entry.kind, summary }, ...prev].slice(0, 10)
        );
      });
    });

    return {
      state: { tracing, traceRows, snapshotText, traceSummary, traceBtnLabel },
      actions: {
        toggleTrace() {
          tracing.update((v) => !v);
        },
        clearTrace() {
          traceRows.value = [];
        },
        captureSnapshot() {
          if (!appRef) return;
          const snap = appRef.inspect();
          snapshotText.value = JSON.stringify(
            {
              version: snap.version,
              stats: snap.stats,
              instances: snap.instances.map((i) => ({
                id: i.id,
                component: i.component,
                parentId: i.parentId,
                bindingsCount: i.bindingsCount,
                lists: i.lists.map((l) => `${l.listPath}[${l.keys.length}]`),
              })),
            },
            null,
            2
          );
        },
      },
      onDisconnect() {
        unsub?.();
      },
    };
  },
});

const IntegrationHub = defineComponent({
  name: 'integration-hub',
  setup({ sleep }) {
    const tab = signal('importmap');
    const copyLabel = signal('Copy Snippet');
    const filename = computed(() => STACK_SNIPPETS[tab.value].filename);
    const code = computed(() => STACK_SNIPPETS[tab.value].code);
    const isImportmap = computed(() => tab.value === 'importmap');
    const isSymfony = computed(() => tab.value === 'symfony');
    const isFragments = computed(() => tab.value === 'fragments');
    const isStarfall = computed(() => tab.value === 'starfall');
    const isCli = computed(() => tab.value === 'cli');

    return {
      state: {
        filename,
        code,
        copyLabel,
        isImportmap,
        isSymfony,
        isFragments,
        isStarfall,
        isCli,
      },
      actions: {
        select(_ev, { args }) {
          if (args.tab && Object.hasOwn(STACK_SNIPPETS, args.tab)) {
            tab.value = args.tab;
          }
        },
        async copy() {
          try {
            await navigator.clipboard.writeText(code.peek());
            copyLabel.value = 'Copied!';
            await sleep(1500);
            copyLabel.value = 'Copy Snippet';
          } catch {
            copyLabel.value = 'Unavailable';
          }
        },
      },
    };
  },
});

const ScionInspector = createInspectorComponent(() => appRef);

appRef = createApp({
  components: [
    SiteChrome,
    HeroTelemetry,
    ProofSignals,
    NodeStamp,
    ProofLists,
    ProofAsync,
    SwapCounter,
    SwapInflight,
    SwapCart,
    ProofSwaps,
    ProofContracts,
    ProofParentIsland,
    ProofChildIsland,
    ProofCssPairing,
    ProofAiConsole,
    IntegrationHub,
    ScionInspector,
  ],
}).start();
