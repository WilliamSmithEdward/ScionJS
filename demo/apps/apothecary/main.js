import './apothecary.sf.css';
import rawCss from './apothecary.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, event, prop, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const TIER_SEEDS = {
  top: [
    { id: 'bergamot', name: 'Calabrian Bergamot', drops: 6 },
    { id: 'neroli', name: 'Bitter Neroli', drops: 3 },
    { id: 'cardamom', name: 'Green Cardamom', drops: 2 },
  ],
  heart: [
    { id: 'iris', name: 'Florentine Orris', drops: 5 },
    { id: 'rose', name: 'Damask Rose', drops: 4 },
    { id: 'clove', name: 'Clove Bud', drops: 1 },
  ],
  base: [
    { id: 'benzoin', name: 'Siam Benzoin', drops: 6 },
    { id: 'vetiver', name: 'Bourbon Vetiver', drops: 4 },
    { id: 'cedar', name: 'Atlas Cedar', drops: 3 },
  ],
};

const AccordTier = defineComponent({
  name: 'accord-tier',
  props: {
    tier: prop.enum(['top', 'heart', 'base']),
    heading: prop.string(),
  },
  events: {
    'accord-changed': event('Emitted whenever drops change in this tier'),
  },
  setup({ props, emit }) {
    const rawNotes = signal(TIER_SEEDS[props.tier].map((n) => ({ ...n })));

    const notes = computed(() =>
      rawNotes.value.map((n) => ({
        ...n,
        dropsLabel: `${n.drops} dr`,
      }))
    );

    const tierDrops = computed(() => {
      const sum = rawNotes.value.reduce((acc, n) => acc + n.drops, 0);
      return `${sum} drops`;
    });

    const tierLabel = computed(() => props.tier.toUpperCase());

    const broadcast = () => {
      emit('accord-changed', {
        tier: props.tier,
        notes: rawNotes.peek().map((n) => ({ ...n, tier: props.tier })),
      });
    };

    return {
      state: {
        tier: props.tier,
        tierLabel,
        heading: props.heading,
        notes,
        tierDrops,
      },
      actions: {
        incDrop(_ev, { key }) {
          rawNotes.update((list) =>
            list.map((n) => (n.id === key ? { ...n, drops: Math.min(20, n.drops + 1) } : n))
          );
          broadcast();
        },
        decDrop(_ev, { key }) {
          rawNotes.update((list) =>
            list.map((n) => (n.id === key ? { ...n, drops: Math.max(0, n.drops - 1) } : n))
          );
          broadcast();
        },
      },
    };
  },
});

const PerfumeOrgan = defineComponent({
  name: 'perfume-organ',
  setup({ task, sleep }) {
    const byTier = signal({
      top: TIER_SEEDS.top.map((n) => ({ ...n, tier: 'top' })),
      heart: TIER_SEEDS.heart.map((n) => ({ ...n, tier: 'heart' })),
      base: TIER_SEEDS.base.map((n) => ({ ...n, tier: 'base' })),
    });

    const allActive = computed(() => {
      const t = byTier.value;
      return [...t.top, ...t.heart, ...t.base].filter((n) => n.drops > 0);
    });

    const totalDrops = computed(() => allActive.value.reduce((acc, n) => acc + n.drops, 0));
    const totalDropsLabel = computed(() => `${totalDrops.value} total drops`);

    const formulaRows = computed(() => {
      const total = Math.max(1, totalDrops.value);
      return allActive.value.map((n) => ({
        ...n,
        pctLabel: `${((n.drops / total) * 100).toFixed(1)}%`,
      }));
    });

    const balanceText = computed(() => {
      const total = Math.max(1, totalDrops.value);
      const t = byTier.value;
      const sum = (arr) => Math.round((arr.reduce((a, x) => a + x.drops, 0) / total) * 100);
      return `${sum(t.top)}% Top / ${sum(t.heart)}% Heart / ${sum(t.base)}% Base`;
    });

    const accordTitle = computed(() => {
      const t = byTier.value;
      const baseSum = t.base.reduce((a, x) => a + x.drops, 0);
      const topSum = t.top.reduce((a, x) => a + x.drops, 0);
      if (baseSum >= topSum + 4) return 'Nocturne Amber Extrait';
      if (topSum >= baseSum + 4) return 'Eau de Cologne Imperiale';
      return 'Wiener Chypre Classique';
    });

    let trialNum = 0;
    const trialLog = signal([]);

    const macerate = task(
      async (sig, label) => {
        const id = `trial-${++trialNum}`;
        trialLog.update((prev) => [{ id, batch: label, state: 'macerating...' }, ...prev].slice(0, 6));
        sig.addEventListener('abort', () => {
          trialLog.update((prev) =>
            prev.map((row) => (row.id === id ? { ...row, state: 'aborted' } : row))
          );
        });
        await sleep(580, sig);
        trialLog.update((prev) =>
          prev.map((row) => (row.id === id ? { ...row, state: 'bottled' } : row))
        );
        return `Approved ${label}`;
      },
      { mode: 'enqueue', initialData: 'No trials queued yet.' }
    );

    return {
      state: {
        accordTitle,
        totalDropsLabel,
        formulaRows,
        balanceText,
        macerate,
        trialLog,
      },
      actions: {
        onTierUpdate(ev) {
          const detail = ev.detail;
          if (!detail?.tier || !Array.isArray(detail.notes)) return;
          byTier.update((prev) => ({ ...prev, [detail.tier]: detail.notes }));
        },
        queueTrial() {
          const label = `Vial #${trialNum + 1} (${accordTitle.peek()})`;
          void macerate.run(label);
        },
        cancelTrials() {
          macerate.cancel();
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
  jsPath: 'demo/apps/apothecary/main.js',
  htmlPath: 'demo/apps/apothecary/index.html',
  cssPath: 'demo/apps/apothecary/apothecary.sf.css',
});

appRef = createApp({
  components: [PerfumeOrgan, AccordTier, ScionInspector, ScionSourceViewer],
}).start();
