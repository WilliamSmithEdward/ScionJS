import './exchange.sf.css';
import rawCss from './exchange.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const INITIAL_PARCELS = [
  { id: 'p1', lot: 'ANT-408', cut: 'Emerald Step', carat: 2.42, clarity: 'IF', color: 'D', origin: 'Botswana', price: 34800, delta: 250 },
  { id: 'p2', lot: 'ANT-411', cut: 'Royal Asscher', carat: 3.15, clarity: 'VVS1', color: 'E', origin: 'Canada', price: 48200, delta: -150 },
  { id: 'p3', lot: 'ANT-419', cut: 'Old Mine Cushion', carat: 1.85, clarity: 'VS1', color: 'F', origin: 'Namibia', price: 19400, delta: 100 },
  { id: 'p4', lot: 'ANT-425', cut: 'Radiant Square', carat: 4.10, clarity: 'IF', color: 'D', origin: 'Botswana', price: 79500, delta: 600 },
  { id: 'p5', lot: 'ANT-432', cut: 'Pear Brilliant', carat: 2.08, clarity: 'VVS1', color: 'E', origin: 'South Africa', price: 27900, delta: 0 },
  { id: 'p6', lot: 'ANT-440', cut: 'Marquise Antique', carat: 1.44, clarity: 'VS1', color: 'G', origin: 'Canada', price: 14100, delta: 200 },
];

const formatEur = (n) => `€${n.toLocaleString('en-US')}`;

const BourseDesk = defineComponent({
  name: 'bourse-desk',
  refs: {
    certDialog: { tag: 'dialog' },
  },
  setup({ refs, task, sleep }) {
    const parcels = signal(INITIAL_PARCELS);
    const clarityFilter = signal('ALL');
    const minCaratTenths = signal(10);
    const selectedId = signal('p1');

    const minCarat = computed(() => minCaratTenths.value / 10);
    const minCaratLabel = computed(() => `${minCarat.value.toFixed(1)} ct`);

    const visibleParcels = computed(() =>
      parcels.value
        .filter((p) => {
          if (clarityFilter.value !== 'ALL' && p.clarity !== clarityFilter.value) return false;
          return p.carat >= minCarat.value;
        })
        .map((p) => ({
          ...p,
          selected: p.id === selectedId.value,
          caratLabel: `${p.carat.toFixed(2)} ct`,
          gradeLine: `${p.carat.toFixed(2)} ct · Color ${p.color} · ${p.clarity} · ${p.origin}`,
          priceLabel: formatEur(p.price),
          deltaLabel: p.delta >= 0 ? `+€${p.delta}` : `-€${Math.abs(p.delta)}`,
        }))
    );

    const selected = computed(() => {
      const list = visibleParcels.value;
      const found = list.find((p) => p.id === selectedId.value);
      if (found) return found;
      const fallback = parcels.value[0];
      return {
        ...fallback,
        caratLabel: `${fallback.carat.toFixed(2)} ct`,
        priceLabel: formatEur(fallback.price),
      };
    });

    const floorSummary = computed(() => {
      const list = visibleParcels.value;
      const totalVal = list.reduce((s, p) => s + p.price, 0);
      return `${list.length} parcels · Total ${formatEur(totalVal)}`;
    });

    const certSummary = computed(() => {
      const s = selected.value;
      return `Parcel ${s.lot} (${s.cut}, ${s.caratLabel}, Color ${s.color}, Clarity ${s.clarity}, provenance ${s.origin}) has been weighed and sealed under Antwerp Bourse escrow custody.`;
    });

    const escrowTask = task(
      async (sig, lotId) => {
        await sleep(620, sig);
        parcels.update((list) =>
          list.map((p) => (p.id === lotId ? { ...p, price: p.price + 500, delta: p.delta + 500 } : p))
        );
        return `Escrow bid confirmed on ${selected.peek().lot} (+€500).`;
      },
      { mode: 'drop', initialData: 'Drop-mode escrow lock prevents duplicate bids while verifying.' }
    );

    const isAll = computed(() => clarityFilter.value === 'ALL');
    const isIF = computed(() => clarityFilter.value === 'IF');
    const isVVS1 = computed(() => clarityFilter.value === 'VVS1');
    const isVS1 = computed(() => clarityFilter.value === 'VS1');

    return {
      state: {
        minCaratTenths,
        minCaratLabel,
        visibleParcels,
        selected,
        floorSummary,
        certSummary,
        escrowTask,
        isAll,
        isIF,
        isVVS1,
        isVS1,
      },
      actions: {
        setClarity(_ev, { args }) {
          if (args.clarity) clarityFilter.value = args.clarity;
        },
        setMinCarat(ev) {
          minCaratTenths.value = Number(ev.currentTarget.value);
        },
        selectParcel(_ev, { key }) {
          if (key) selectedId.value = key;
        },
        simulateTick() {
          parcels.update((list) => {
            const shifted = list.map((p, i) => {
              const step = ((i % 2 === 0 ? 1 : -1) * 150) + 100;
              return { ...p, price: Math.max(8000, p.price + step), delta: step };
            });
            return [...shifted].sort((a, b) => b.price - a.price);
          });
        },
        placeEscrowBid() {
          void escrowTask.run(selected.peek().id);
        },
        openCertificate() {
          if (!refs.certDialog.open) refs.certDialog.showModal();
        },
        closeCertificate() {
          if (refs.certDialog.open) refs.certDialog.close();
        },
        closeCertBackdrop(ev) {
          if (ev.target === refs.certDialog) refs.certDialog.close();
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
  jsPath: 'demo/apps/exchange/main.js',
  htmlPath: 'demo/apps/exchange/index.html',
  cssPath: 'demo/apps/exchange/exchange.sf.css',
});

appRef = createApp({
  components: [BourseDesk, ScionInspector, ScionSourceViewer],
}).start();
