import '../styles/scion-site.sf.css';
import { computed, createApp, defineComponent, event, prop, signal } from 'scionjs';
import { SHOWCASE_APPS } from './showcase-data.js';
import { createInspectorComponent } from '../shared/inspector.js';

const INTEGRATION_SNIPPETS = {
  importmap: {
    filename: 'index.html (Zero-Build Native ESM)',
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
    filename: 'templates/orders/index.html.twig (Symfony AssetMapper + Twig SSR)',
    code: `{# php bin/console importmap:require scionjs #}
<section data-sc="order-queue" data-sc-prop-endpoint="{{ path('api_orders') }}">
  <script type="application/json" data-sc-props>
    {{ { initialOrders: orders }|json_encode|raw }}
  </script>

  <ul data-sc-list="orders" data-sc-key="id">
    {# Existing Twig SSR rows are adopted in-place with zero flicker #}
    {% for order in orders %}
      <li data-sc-item-key="{{ order.id }}" data-sf="ledger-row">
        <span data-sc-bind="text=item.reference">{{ order.reference }}</span>
        <span data-sc-bind="text=item.status">{{ order.status }}</span>
      </li>
    {% endfor %}

    <template>
      <li data-sf="ledger-row">
        <span data-sc-bind="text=item.reference"></span>
        <span data-sc-bind="text=item.status"></span>
      </li>
    </template>
  </ul>
</section>`,
  },
  fragments: {
    filename: 'Turbo Frames / HTMX / Native Fragment Swaps',
    code: `<!-- ScionJS watches the document with a single MutationObserver.
     When Turbo, HTMX, or replaceChildren() swaps HTML fragments:
     1. Removed [data-sc] islands disconnect and abort active tasks.
     2. Newly inserted [data-sc] islands validate contracts and mount.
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
    filename: 'StarfallCSS + ScionJS (Zero Coupling, 100% Native Pairing)',
    code: `<!-- HTML owns structure. StarfallCSS (data-sf) owns presentation.
     ScionJS (data-sc-*) owns state-to-DOM sync with zero inline styles. -->

<article
  data-sc="deploy-card"
  data-sf="folio-card | p:6"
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
};

let appRef = null;
let swapCounter = 0;

/* -------------------------------------------------------------------------- */
/* 1. Site Chrome (Theme Toggle + Copy Install Command)                       */
/* -------------------------------------------------------------------------- */
const SiteChrome = defineComponent({
  name: 'site-chrome',
  setup({ sleep }) {
    const theme = signal('light');
    const copyText = signal('npm install scionjs');
    const isDark = computed(() => theme.value === 'dark');
    const themeLabel = computed(() => (isDark.value ? 'Dark' : 'Light'));

    return {
      state: { theme, isDark, themeLabel, copyText },
      actions: {
        toggleTheme() {
          theme.value = theme.value === 'light' ? 'dark' : 'light';
          document.documentElement.setAttribute('data-theme', theme.value);
        },
        async copyInstall() {
          try {
            await navigator.clipboard.writeText('npm install scionjs');
            copyText.value = 'Copied: npm install scionjs';
            await sleep(1700);
            copyText.value = 'npm install scionjs';
          } catch {
            copyText.value = 'npm install scionjs';
          }
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* 2. Hero Live Graft Widget                                                  */
/* -------------------------------------------------------------------------- */
const HeroGraft = defineComponent({
  name: 'hero-graft',
  props: {
    initial: prop.number({ default: 3 }),
  },
  events: {
    grafted: event('Fired when the hero specimen updates'),
  },
  setup({ props, task, sleep, emit }) {
    const shoots = signal(props.initial);
    const grafted = signal(false);
    const domWrites = signal(0);

    const verify = task(
      async (sig) => {
        await sleep(520, sig);
        return `Verified ${shoots.peek()} shoots`;
      },
      { mode: 'latest', initialData: 'Ready to verify' }
    );

    const shootSummary = computed(() =>
      shoots.value === 1 ? '1 active shoot' : `${shoots.value} active shoots`
    );
    const badgeLabel = computed(() => (grafted.value ? 'Grafted (@variant featured)' : 'Rootstock'));

    return {
      state: { shoots, grafted, domWrites, verify, shootSummary, badgeLabel },
      actions: {
        addShoot() {
          shoots.update((n) => Math.min(24, n + 1));
          domWrites.update((n) => n + 1);
          emit('grafted');
        },
        pruneShoot() {
          shoots.update((n) => Math.max(0, n - 1));
          domWrites.update((n) => n + 1);
          emit('grafted');
        },
        toggleGraft() {
          grafted.update((v) => !v);
          domWrites.update((n) => n + 1);
        },
        runCheck() {
          domWrites.update((n) => n + 1);
          void verify.run();
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* 3. 10-App Specimen Folio Showcase                                          */
/* -------------------------------------------------------------------------- */
const SpecimenShowcase = defineComponent({
  name: 'specimen-showcase',
  setup() {
    const polarityFilter = signal('all');
    const selectedId = signal('atelier');

    const visibleApps = computed(() => {
      const list =
        polarityFilter.value === 'all'
          ? SHOWCASE_APPS
          : SHOWCASE_APPS.filter((a) => a.polarity === polarityFilter.value);
      return list.map((a) => ({
        ...a,
        selected: a.id === selectedId.value,
      }));
    });

    const selected = computed(
      () => SHOWCASE_APPS.find((a) => a.id === selectedId.value) ?? SHOWCASE_APPS[0]
    );

    const filterAll = computed(() => polarityFilter.value === 'all');
    const filterLight = computed(() => polarityFilter.value === 'light');
    const filterDark = computed(() => polarityFilter.value === 'dark');
    const countLabel = computed(() => `${visibleApps.value.length} of 10 sub-apps`);

    const isAtelier = computed(() => selected.value.id === 'atelier');
    const isDispatch = computed(() => selected.value.id === 'dispatch');
    const isApothecary = computed(() => selected.value.id === 'apothecary');
    const isLoom = computed(() => selected.value.id === 'loom');
    const isExchange = computed(() => selected.value.id === 'exchange');
    const isDarkroom = computed(() => selected.value.id === 'darkroom');
    const isHarbor = computed(() => selected.value.id === 'harbor');
    const isFolio = computed(() => selected.value.id === 'folio');
    const isFoundry = computed(() => selected.value.id === 'foundry');
    const isTerra = computed(() => selected.value.id === 'terra');

    return {
      state: {
        visibleApps,
        selected,
        filterAll,
        filterLight,
        filterDark,
        countLabel,
        isAtelier,
        isDispatch,
        isApothecary,
        isLoom,
        isExchange,
        isDarkroom,
        isHarbor,
        isFolio,
        isFoundry,
        isTerra,
      },
      actions: {
        setFilter(_ev, { args }) {
          if (args.polarity === 'all' || args.polarity === 'light' || args.polarity === 'dark') {
            polarityFilter.value = args.polarity;
            const list = visibleApps.peek();
            if (list.length > 0 && !list.some((item) => item.id === selectedId.peek())) {
              selectedId.value = list[0].id;
            }
          }
        },
        selectApp(_ev, { item }) {
          if (item?.id) selectedId.value = item.id;
        },
        stepNext() {
          const list = visibleApps.peek();
          const idx = list.findIndex((a) => a.id === selectedId.peek());
          const next = list[(idx + 1) % list.length];
          if (next) selectedId.value = next.id;
        },
        stepPrev() {
          const list = visibleApps.peek();
          const idx = list.findIndex((a) => a.id === selectedId.peek());
          const prev = list[(idx - 1 + list.length) % list.length];
          if (prev) selectedId.value = prev.id;
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* 4. Interactive Graft Lab (4 Live Capabilities)                             */
/* -------------------------------------------------------------------------- */
const GraftLab = defineComponent({
  name: 'graft-lab',
  refs: {
    swapHost: { tag: 'div' },
    fragA: { tag: 'template' },
    fragB: { tag: 'template' },
    fragC: { tag: 'template' },
  },
  setup({ refs, task, sleep }) {
    const activeTab = signal('signals');
    const isSignals = computed(() => activeTab.value === 'signals');
    const isLists = computed(() => activeTab.value === 'lists');
    const isAsync = computed(() => activeTab.value === 'async');
    const isSwaps = computed(() => activeTab.value === 'swaps');

    // Lab A: Fine-grained signal sync
    const specimenName = signal('Olea europaea');
    const batchSize = signal(4);
    const promoted = signal(false);
    const formattedHeader = computed(
      () => `${specimenName.value || 'Unnamed'} × ${batchSize.value} cuttings`
    );

    // Lab B: Keyed <template> reconciliation with DOM Node Identity Stamp
    let nextId = 5;
    const keyedItems = signal([
      { id: 's-1', name: 'Quercus suber', zone: 'Plot A', count: 3 },
      { id: 's-2', name: 'Citrus bergamia', zone: 'Plot B', count: 5 },
      { id: 's-3', name: 'Ficus carica', zone: 'Plot C', count: 2 },
      { id: 's-4', name: 'Laurus nobilis', zone: 'Plot D', count: 4 },
    ]);
    const newItemName = signal('');
    const listSummary = computed(
      () => `${keyedItems.value.length} keyed rows · DOM nodes move in-place without recreation`
    );

    // Lab C: Async cancellation concurrency visualizer
    const concurrencyMode = signal('latest');
    const isLatest = computed(() => concurrencyMode.value === 'latest');
    const isDrop = computed(() => concurrencyMode.value === 'drop');
    const isEnqueue = computed(() => concurrencyMode.value === 'enqueue');
    const asyncLog = signal([]);
    let reqSeq = 0;

    const pushLog = (id, label, state) => {
      asyncLog.update((prev) => [{ id, label, state }, ...prev].slice(0, 6));
    };

    const makeAsyncTask = (mode) =>
      task(
        async (sig, label) => {
          const entryId = `req-${++reqSeq}`;
          pushLog(entryId, `${label} (${mode})`, 'pending');
          sig.addEventListener('abort', () => {
            asyncLog.update((prev) =>
              prev.map((row) => (row.id === entryId ? { ...row, state: 'aborted' } : row))
            );
          });
          await sleep(650, sig);
          asyncLog.update((prev) =>
            prev.map((row) => (row.id === entryId ? { ...row, state: 'resolved' } : row))
          );
          return `Completed ${label}`;
        },
        { mode, initialData: 'Fire rapid clicks to watch cancellation' }
      );

    const latestTask = makeAsyncTask('latest');
    const dropTask = makeAsyncTask('drop');
    const enqueueTask = makeAsyncTask('enqueue');

    const activeTask = computed(() => {
      if (concurrencyMode.value === 'drop') return dropTask;
      if (concurrencyMode.value === 'enqueue') return enqueueTask;
      return latestTask;
    });
    const activeStatus = computed(() => activeTask.value.status.value);
    const activePending = computed(() => activeTask.value.pending.value);
    const activeData = computed(() => activeTask.value.data.value);
    const activeStats = computed(
      () =>
        `runs: ${activeTask.value.runCount.value} · aborted: ${activeTask.value.abortedCount.value}`
    );

    // Lab D: Native MutationObserver Fragment Swap
    const activeFrag = signal('none');
    const swapHistory = signal([]);

    const mountFragment = (key, templateEl) => {
      const clone = templateEl.content.cloneNode(true);
      refs.swapHost.replaceChildren(clone);
      activeFrag.value = key;
      swapCounter += 1;
      swapHistory.update((prev) =>
        [
          {
            id: `sw-${swapCounter}`,
            summary: `Swap #${swapCounter}: mounted [${key}] via MutationObserver`,
          },
          ...prev,
        ].slice(0, 5)
      );
    };

    return {
      state: {
        isSignals,
        isLists,
        isAsync,
        isSwaps,
        specimenName,
        batchSize,
        promoted,
        formattedHeader,
        keyedItems,
        newItemName,
        listSummary,
        isLatest,
        isDrop,
        isEnqueue,
        asyncLog,
        activeStatus,
        activePending,
        activeData,
        activeStats,
        activeFrag,
        swapHistory,
      },
      actions: {
        selectTab(_ev, { args }) {
          if (args.tab) activeTab.value = args.tab;
        },
        onSpecimenInput(ev) {
          specimenName.value = ev.currentTarget.value;
        },
        incBatch() {
          batchSize.update((n) => Math.min(32, n + 1));
        },
        decBatch() {
          batchSize.update((n) => Math.max(1, n - 1));
        },
        togglePromoted() {
          promoted.update((v) => !v);
        },
        onNewItemInput(ev) {
          newItemName.value = ev.currentTarget.value;
        },
        addKeyedItem(ev) {
          ev.preventDefault();
          const label = newItemName.peek().trim() || `Cultivar #${nextId}`;
          const id = `s-${nextId++}`;
          keyedItems.update((list) => [{ id, name: label, zone: 'Plot E', count: 1 }, ...list]);
          newItemName.value = '';
        },
        reverseList() {
          keyedItems.update((list) => [...list].reverse());
        },
        bumpItem(_ev, { key }) {
          keyedItems.update((list) =>
            list.map((row) => (row.id === key ? { ...row, count: row.count + 1 } : row))
          );
        },
        removeItem(_ev, { key }) {
          keyedItems.update((list) => list.filter((row) => row.id !== key));
        },
        setMode(_ev, { args }) {
          if (args.mode === 'latest' || args.mode === 'drop' || args.mode === 'enqueue') {
            concurrencyMode.value = args.mode;
          }
        },
        fireRequest() {
          const label = `Query #${reqSeq + 1}`;
          void activeTask.peek().run(label);
        },
        cancelActive() {
          activeTask.peek().cancel();
        },
        swapToA() {
          mountFragment('frag-counter', refs.fragA);
        },
        swapToB() {
          mountFragment('frag-ping', refs.fragB);
        },
        swapToC() {
          mountFragment('frag-note', refs.fragC);
        },
        clearSwap() {
          refs.swapHost.replaceChildren();
          activeFrag.value = 'none';
        },
      },
    };
  },
});

/* Fragment-swapped micro-islands for Lab D */
const FragCounter = defineComponent({
  name: 'frag-counter',
  setup() {
    const n = signal(1);
    return {
      state: { n },
      actions: {
        bump() {
          n.update((v) => v + 1);
        },
      },
    };
  },
});

const FragPing = defineComponent({
  name: 'frag-ping',
  setup({ task, sleep }) {
    const ping = task(
      async (sig) => {
        await sleep(900, sig);
        return `ACK @ ${new Date().toLocaleTimeString()}`;
      },
      { mode: 'latest', initialData: 'Idle (swap mid-flight to auto-abort!)' }
    );
    return {
      state: { ping },
      actions: {
        send() {
          void ping.run();
        },
      },
    };
  },
});

const FragNote = defineComponent({
  name: 'frag-note',
  setup() {
    const note = signal('Swapped cleanly with zero manual wiring.');
    const chars = computed(() => `${note.value.length} chars`);
    return {
      state: { note, chars },
      actions: {
        edit(ev) {
          note.value = ev.currentTarget.value;
        },
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* 5. Integration Hub Tabs + Live Embedded AI Snapshot                        */
/* -------------------------------------------------------------------------- */
const IntegrationHub = defineComponent({
  name: 'integration-hub',
  setup({ sleep }) {
    const tab = signal('importmap');
    const copyLabel = signal('Copy Snippet');
    const filename = computed(() => INTEGRATION_SNIPPETS[tab.value].filename);
    const code = computed(() => INTEGRATION_SNIPPETS[tab.value].code);
    const isImportmap = computed(() => tab.value === 'importmap');
    const isSymfony = computed(() => tab.value === 'symfony');
    const isFragments = computed(() => tab.value === 'fragments');
    const isStarfall = computed(() => tab.value === 'starfall');

    return {
      state: {
        filename,
        code,
        copyLabel,
        isImportmap,
        isSymfony,
        isFragments,
        isStarfall,
      },
      actions: {
        select(_ev, { args }) {
          if (args.tab && Object.hasOwn(INTEGRATION_SNIPPETS, args.tab)) {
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

const LiveSnapshotCard = defineComponent({
  name: 'live-snapshot-card',
  setup() {
    const preview = signal('Click "Capture Live Snapshot" to inspect mounted ScionJS components.');
    const summary = signal('Live app.inspect() output');

    return {
      state: { preview, summary },
      actions: {
        capture() {
          if (!appRef) return;
          const snap = appRef.inspect();
          summary.value = `${snap.stats.mountedInstances} live instances · ${snap.stats.registeredComponents} contracts · ${snap.stats.diagnosticCount} errors`;
          preview.value = JSON.stringify(
            {
              version: snap.version,
              stats: snap.stats,
              instances: snap.instances.map((i) => ({
                id: i.id,
                component: i.component,
                bindingsCount: i.bindingsCount,
                actions: i.actions,
              })),
            },
            null,
            2
          );
        },
      },
    };
  },
});

const ScionInspector = createInspectorComponent(() => appRef);

appRef = createApp({
  components: [
    SiteChrome,
    HeroGraft,
    SpecimenShowcase,
    GraftLab,
    FragCounter,
    FragPing,
    FragNote,
    IntegrationHub,
    LiveSnapshotCard,
    ScionInspector,
  ],
}).start();
