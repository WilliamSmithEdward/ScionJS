import './foundry.sf.css';
import rawCss from './foundry.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const METAL_SORTS = [
  { id: 'g-amp', glyph: '&', name: 'Ampersand', cat: 'symbol', em: 780 },
  { id: 'g-pilcrow', glyph: '¶', name: 'Pilcrow', cat: 'symbol', em: 610 },
  { id: 'g-sect', glyph: '§', name: 'Section', cat: 'symbol', em: 540 },
  { id: 'g-dagger', glyph: '‡', name: 'Double Dagger', cat: 'symbol', em: 500 },
  { id: 'g-ae', glyph: 'Æ', name: 'AE Ligature', cat: 'display', em: 940 },
  { id: 'g-oe', glyph: 'Œ', name: 'OE Ligature', cat: 'display', em: 960 },
  { id: 'g-q', glyph: 'Q', name: 'Swash Q', cat: 'display', em: 820 },
  { id: 'g-r', glyph: 'R', name: 'Legged R', cat: 'display', em: 710 },
  { id: 'g-fl', glyph: 'ﬂ', name: 'fl Ligature', cat: 'display', em: 620 },
  { id: 'g-star', glyph: '✳', name: 'Fleuron', cat: 'symbol', em: 680 },
  { id: 'g-eth', glyph: 'Ð', name: 'Capital Eth', cat: 'display', em: 790 },
  { id: 'g-inter', glyph: '‽', name: 'Interrobang', cat: 'symbol', em: 590 },
];

const TypeFoundry = defineComponent({
  name: 'type-foundry',
  setup({ task, sleep }) {
    const galleyText = signal('Hand-Cast Type & Proofing Galley § 1928');
    const size = signal('lg');
    const isItalic = signal(false);
    const isWide = signal(false);
    const isVermilion = signal(false);
    const isMono = signal(false);
    const category = signal('all');
    const sortByWidth = signal(false);

    const isMd = computed(() => size.value === 'md');
    const isLg = computed(() => size.value === 'lg');
    const isXl = computed(() => size.value === 'xl');
    const catAll = computed(() => category.value === 'all');
    const catDisplay = computed(() => category.value === 'display');
    const catSymbol = computed(() => category.value === 'symbol');
    const sortLabel = computed(() => (sortByWidth.value ? 'Sort: Natural' : 'Sort: Em Width'));

    const visibleSorts = computed(() => {
      const filtered = METAL_SORTS.filter(
        (s) => category.value === 'all' || s.cat === category.value
      );
      const list = sortByWidth.value ? [...filtered].sort((a, b) => b.em - a.em) : filtered;
      return list.map((s) => ({
        ...s,
        widthLabel: `${s.em}u`,
      }));
    });

    const kerningTask = task(
      async (sig, text) => {
        await sleep(340, sig);
        const pairs = Math.max(0, text.trim().length - 1);
        const tightPairs = (text.match(/(AV|AW|To|Ty|Wa|Va|LT|Tr|Te)/g) ?? []).length;
        return `${pairs} pairs scanned · ${tightPairs} optical kerning adjustments flagged`;
      },
      { mode: 'latest', initialData: 'Ready to scan galley text pairs.' }
    );

    return {
      state: {
        galleyText,
        isMd,
        isLg,
        isXl,
        isItalic,
        isWide,
        isVermilion,
        isMono,
        catAll,
        catDisplay,
        catSymbol,
        sortLabel,
        visibleSorts,
        kerningTask,
      },
      actions: {
        onGalleyInput(ev) {
          galleyText.value = ev.currentTarget.value;
        },
        setSize(_ev, { args }) {
          if (args.size === 'md' || args.size === 'lg' || args.size === 'xl') {
            size.value = args.size;
          }
        },
        toggleItalic() {
          isItalic.update((v) => !v);
        },
        toggleWide() {
          isWide.update((v) => !v);
        },
        toggleVermilion() {
          isVermilion.update((v) => !v);
        },
        toggleMono() {
          isMono.update((v) => !v);
        },
        setCat(_ev, { args }) {
          if (args.cat) category.value = args.cat;
        },
        toggleSortWidth() {
          sortByWidth.update((v) => !v);
        },
        stampGlyph(_ev, { item }) {
          if (!item?.glyph) return;
          galleyText.update((t) => `${t} ${item.glyph}`);
        },
        auditKerning() {
          void kerningTask.run(galleyText.peek());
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
  jsPath: 'demo/apps/foundry/main.js',
  htmlPath: 'demo/apps/foundry/index.html',
  cssPath: 'demo/apps/foundry/foundry.sf.css',
});

appRef = createApp({
  components: [TypeFoundry, ScionInspector, ScionSourceViewer],
}).start();
