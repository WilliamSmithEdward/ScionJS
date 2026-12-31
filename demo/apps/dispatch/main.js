import './dispatch.sf.css';
import rawCss from './dispatch.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const INITIAL_TRAINS = [
  { id: 't1', code: 'NOZ-24', line: 'nozomi', service: 'NOZOMI', destination: 'Shin-Osaka Express', mins: 4, platform: 14, status: 'BOARDING' },
  { id: 't2', code: 'HIK-508', line: 'hikari', service: 'HIKARI', destination: 'Kyoto / Nagoya', mins: 9, platform: 16, status: 'ON TIME' },
  { id: 't3', code: 'HAY-19', line: 'hayabusa', service: 'HAYABUSA', destination: 'Sendai / Morioka', mins: 12, platform: 21, status: 'ON TIME' },
  { id: 't4', code: 'KOD-714', line: 'kodama', service: 'KODAMA', destination: 'Shizuoka Local', mins: 17, platform: 15, status: 'DELAYED' },
  { id: 't5', code: 'NOZ-26', line: 'nozomi', service: 'NOZOMI', destination: 'Hakata Super Express', mins: 22, platform: 18, status: 'ON TIME' },
  { id: 't6', code: 'HIK-510', line: 'hikari', service: 'HIKARI', destination: 'Okayama Rapid', mins: 29, platform: 17, status: 'ON TIME' },
];

const STATUS_CYCLE = ['ON TIME', 'BOARDING', 'DELAYED', 'DEPARTED'];

const RailConcourse = defineComponent({
  name: 'rail-concourse',
  refs: {
    panelHost: { tag: 'div' },
    tplConsist: { tag: 'template' },
    tplBulletin: { tag: 'template' },
    tplInterlock: { tag: 'template' },
  },
  setup({ refs, task, sleep }) {
    const trains = signal(INITIAL_TRAINS);
    const clockMins = signal(14 * 60 + 18);
    const query = signal('');
    const activeFilter = signal('');
    const sortBy = signal('eta');
    const activePanel = signal('none');

    const searchTask = task(
      async (sig, q) => {
        await sleep(180, sig);
        activeFilter.value = q.trim().toLowerCase();
        return activeFilter.value;
      },
      { mode: 'latest', debounce: 220, initialData: '' }
    );

    const formatClock = (total) => {
      const hh = String(Math.floor(total / 60) % 24).padStart(2, '0');
      const mm = String(total % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    };

    const clockText = computed(() => formatClock(clockMins.value));

    const visibleTrains = computed(() => {
      const needle = activeFilter.value;
      const filtered = trains.value.filter(
        (t) =>
          !needle ||
          t.destination.toLowerCase().includes(needle) ||
          t.code.toLowerCase().includes(needle) ||
          t.service.toLowerCase().includes(needle)
      );
      const sorted = [...filtered].sort((a, b) =>
        sortBy.value === 'platform' ? a.platform - b.platform : a.mins - b.mins
      );
      return sorted.map((t) => ({
        ...t,
        eta: formatClock(clockMins.value + t.mins),
        platformLabel: `TRK ${t.platform}`,
        isBoarding: t.status === 'BOARDING',
        isDelayed: t.status === 'DELAYED',
      }));
    });

    const isEmpty = computed(() => visibleTrains.value.length === 0);
    const boardSummary = computed(
      () => `${visibleTrains.value.length} active services · sorted by ${sortBy.value.toUpperCase()}`
    );
    const isConsist = computed(() => activePanel.value === 'consist');
    const isBulletin = computed(() => activePanel.value === 'bulletin');
    const isInterlock = computed(() => activePanel.value === 'interlock');

    const mountPanel = (name, tpl) => {
      refs.panelHost.replaceChildren(tpl.content.cloneNode(true));
      activePanel.value = name;
    };

    return {
      state: {
        query,
        clockText,
        searchTask,
        visibleTrains,
        isEmpty,
        boardSummary,
        isConsist,
        isBulletin,
        isInterlock,
      },
      actions: {
        onSearch(ev) {
          query.value = ev.currentTarget.value;
          void searchTask.run(query.value);
        },
        advanceClock() {
          clockMins.update((m) => m + 2);
          trains.update((list) =>
            list.map((t) => {
              const nextMins = t.mins <= 2 ? 32 : t.mins - 2;
              const nextStatus =
                nextMins <= 5 ? 'BOARDING' : nextMins > 28 ? 'ON TIME' : t.status;
              return { ...t, mins: nextMins, status: nextStatus };
            })
          );
        },
        reorderByPlatform() {
          sortBy.value = 'platform';
        },
        reorderByEta() {
          sortBy.value = 'eta';
        },
        swapPlatform(_ev, { key }) {
          trains.update((list) =>
            list.map((t) => (t.id === key ? { ...t, platform: t.platform >= 21 ? 14 : t.platform + 1 } : t))
          );
        },
        cycleStatus(_ev, { key }) {
          trains.update((list) =>
            list.map((t) => {
              if (t.id !== key) return t;
              const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(t.status) + 1) % STATUS_CYCLE.length];
              return { ...t, status: next };
            })
          );
        },
        swapConsist() {
          mountPanel('consist', refs.tplConsist);
        },
        swapBulletin() {
          mountPanel('bulletin', refs.tplBulletin);
        },
        swapInterlock() {
          mountPanel('interlock', refs.tplInterlock);
        },
      },
    };
  },
});

const RailConsist = defineComponent({
  name: 'rail-consist',
  setup() {
    const loads = signal([42, 68, 89, 77, 54, 31, 63, 48]);
    const cars = computed(() =>
      loads.value.map((pct, i) => ({
        id: `car-${i + 1}`,
        car: `CAR ${i + 1}`,
        pct: `${pct}%`,
        level: pct >= 75 ? 'high' : pct >= 50 ? 'med' : 'low',
      }))
    );
    return {
      state: { cars },
      actions: {
        rebalance() {
          loads.update((arr) => arr.map((v, i) => ((v + 17 + i * 7) % 72) + 22));
        },
      },
    };
  },
});

const RailBulletin = defineComponent({
  name: 'rail-bulletin',
  setup() {
    const acked = signal(false);
    const headline = computed(() =>
      acked.value
        ? 'Section 14B Catenary Check Acknowledged'
        : 'Speed Advisory: 210 km/h on Section 14B (Crosswind 18 m/s)'
    );
    const detail = signal('Track sensors nominal · auto-clears at 15:00 JST');
    return {
      state: { acked, headline, detail },
      actions: {
        acknowledge() {
          acked.update((v) => !v);
        },
      },
    };
  },
});

const RailInterlock = defineComponent({
  name: 'rail-interlock',
  setup({ task, sleep }) {
    const sweep = task(
      async (sig) => {
        await sleep(1200, sig);
        return 'All 12 turnout relays verified locked & clear.';
      },
      { mode: 'latest', initialData: 'Idle. Swap away mid-sweep to verify auto-abort on disconnect.' }
    );
    return {
      state: { sweep },
      actions: {
        runSweep() {
          void sweep.run();
        },
      },
    };
  },
});

const ScionInspector = createInspectorComponent(() => appRef);
const ScionSourceViewer = createSourceViewerComponent({
  js: rawJs,
  html: rawHtml,
  css: rawCss,
  jsPath: 'demo/apps/dispatch/main.js',
  htmlPath: 'demo/apps/dispatch/index.html',
  cssPath: 'demo/apps/dispatch/dispatch.sf.css',
});

appRef = createApp({
  components: [RailConcourse, RailConsist, RailBulletin, RailInterlock, ScionInspector, ScionSourceViewer],
}).start();
