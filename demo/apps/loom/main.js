import './loom.sf.css';
import rawCss from './loom.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, prop, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const DRAFTS = {
  twill: [
    1, 1, 0, 0,
    0, 1, 1, 0,
    0, 0, 1, 1,
    1, 0, 0, 1,
  ],
  herringbone: [
    1, 1, 0, 0,
    0, 1, 1, 0,
    1, 0, 0, 1,
    0, 0, 1, 1,
  ],
  houndstooth: [
    1, 1, 0, 1,
    1, 0, 0, 0,
    0, 1, 1, 1,
    0, 0, 1, 0,
  ],
  basket: [
    1, 1, 0, 0,
    1, 1, 0, 0,
    0, 0, 1, 1,
    0, 0, 1, 1,
  ],
};

const WeavingLoom = defineComponent({
  name: 'weaving-loom',
  refs: {
    specHost: { tag: 'div' },
    specTwill: { tag: 'template' },
    specHerringbone: { tag: 'template' },
    specHoundstooth: { tag: 'template' },
    specBasket: { tag: 'template' },
  },
  setup({ refs }) {
    const draftName = signal('twill');
    const tieup = signal([...DRAFTS.twill]);
    const bobbins = signal([
      { id: 'bob-ultra', label: 'Ultramarine Worsted', color: 'ultramarine', role: 'Primary Warp' },
      { id: 'bob-verm', label: 'Vermilion Mercerized', color: 'vermilion', role: 'Accent Weft' },
      { id: 'bob-ochre', label: 'Ochre Linen Twist', color: 'ochre', role: 'Secondary Warp' },
      { id: 'bob-char', label: 'Charcoal Wool', color: 'charcoal', role: 'Selvedge Weft' },
    ]);

    const tieupCells = computed(() =>
      tieup.value.map((val, i) => ({
        id: `t-${i}`,
        index: i,
        lifted: val === 1,
        label: `Shaft ${Math.floor(i / 4) + 1} Treadle ${(i % 4) + 1}`,
      }))
    );

    const clothCells = computed(() => {
      const mat = tieup.value;
      const b = bobbins.value;
      const warpA = b[0]?.color ?? 'ultramarine';
      const weftA = b[1]?.color ?? 'vermilion';
      const warpB = b[2]?.color ?? 'ochre';
      const weftB = b[3]?.color ?? 'charcoal';

      const out = [];
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const lifted = mat[(r % 4) * 4 + (c % 4)] === 1;
          const isWarp = lifted;
          const threadColor = isWarp
            ? c % 4 < 2
              ? warpA
              : warpB
            : r % 4 < 2
              ? weftA
              : weftB;
          out.push({
            id: `c-${r}-${c}`,
            threadColor,
            desc: `Row ${r + 1}, Col ${c + 1}: ${isWarp ? 'Warp' : 'Weft'} (${threadColor})`,
          });
        }
      }
      return out;
    });

    const floatRatio = computed(() => {
      const liftedCount = tieup.value.reduce((acc, v) => acc + v, 0);
      return `Warp face exposure: ${Math.round((liftedCount / 16) * 100)}%`;
    });

    const isTwill = computed(() => draftName.value === 'twill');
    const isHerringbone = computed(() => draftName.value === 'herringbone');
    const isHoundstooth = computed(() => draftName.value === 'houndstooth');
    const isBasket = computed(() => draftName.value === 'basket');

    const swapSpec = (key) => {
      const map = {
        twill: refs.specTwill,
        herringbone: refs.specHerringbone,
        houndstooth: refs.specHoundstooth,
        basket: refs.specBasket,
      };
      const tpl = map[key];
      if (tpl) refs.specHost.replaceChildren(tpl.content.cloneNode(true));
    };

    // Mount default weave spec fragment immediately
    swapSpec('twill');

    return {
      state: {
        tieupCells,
        clothCells,
        bobbins,
        floatRatio,
        isTwill,
        isHerringbone,
        isHoundstooth,
        isBasket,
      },
      actions: {
        toggleTieup(_ev, { item }) {
          if (!item) return;
          tieup.update((arr) => arr.map((v, i) => (i === item.index ? (v ? 0 : 1) : v)));
        },
        loadDraft(_ev, { args }) {
          if (!args.draft || !DRAFTS[args.draft]) return;
          draftName.value = args.draft;
          tieup.value = [...DRAFTS[args.draft]];
          swapSpec(args.draft);
        },
        rotateBobbins() {
          bobbins.update((list) => [...list.slice(1), list[0]]);
        },
        promoteBobbin(_ev, { key }) {
          bobbins.update((list) => {
            const idx = list.findIndex((b) => b.id === key);
            if (idx <= 0) return list;
            return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
          });
        },
      },
    };
  },
});

const WeaveSpec = defineComponent({
  name: 'weave-spec',
  props: {
    name: prop.string(),
    origin: prop.string(),
  },
  setup({ props }) {
    const stamped = signal(false);
    return {
      state: { name: props.name, origin: props.origin, stamped },
      actions: {
        toggleStamp() {
          stamped.update((v) => !v);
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
  jsPath: 'demo/apps/loom/main.js',
  htmlPath: 'demo/apps/loom/index.html',
  cssPath: 'demo/apps/loom/loom.sf.css',
});

appRef = createApp({
  components: [WeavingLoom, WeaveSpec, ScionInspector, ScionSourceViewer],
}).start();
