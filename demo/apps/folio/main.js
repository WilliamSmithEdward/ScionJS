import './folio.sf.css';
import rawCss from './folio.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const WATERMARKS = [
  { key: 'anchor', text: 'Briquet #478 · Anchor in Circle · Venice / Fabriano Mill, c. 1588-1614' },
  { key: 'crown', text: 'Briquet #4912 · Five-Pointed Crown · Troyes Paper Mill, c. 1602-1628' },
  { key: 'foolscap', text: 'Briquet #15711 · Seven-Pointed Foolscap · Amsterdam Export Rag, c. 1640' },
  { key: 'horn', text: 'Briquet #7855 · Posthorn in Shield · Basel / Angouleme, c. 1635' },
  { key: 'fleur', text: 'Briquet #7120 · Fleur-de-Lis · Lyon Royal Press Stock, c. 1618' },
];

const ConservationBench = defineComponent({
  name: 'conservation-bench',
  refs: {
    stageHost: { tag: 'div' },
    tplIntake: { tag: 'template' },
    tplSewing: { tag: 'template' },
    tplReport: { tag: 'template' },
  },
  setup({ refs, task, sleep }) {
    let nextLeaf = 5;
    const entries = signal([
      { id: 'd1', folioRef: 'Folio A1r', severity: 'critical', stabilized: false, note: 'Front board detached along sewing hinge; needs Kozo spine lining.' },
      { id: 'd2', folioRef: 'Folio C4v', severity: 'moderate', stabilized: true, note: '4cm edge tear mended with 5gsm Tengujo tissue and wheat starch paste.' },
      { id: 'd3', folioRef: 'Folio K8r', severity: 'critical', stabilized: false, note: 'Iron-gall ink burn-through near marginal gloss; aqueous calcium phytate bath queued.' },
      { id: 'd4', folioRef: 'Endpaper', severity: 'moderate', stabilized: true, note: 'Marbled comb-pattern endleaf surface-cleaned with vulcanized sponge.' },
    ]);
    const filter = signal('all');
    const stage = signal('intake');
    const wmQuery = signal('');

    const visibleEntries = computed(() =>
      entries.value.filter((e) => filter.value === 'all' || e.severity === filter.value)
    );

    const progressSummary = computed(() => {
      const done = entries.value.filter((e) => e.stabilized).length;
      return `${done} of ${entries.value.length} leaves stabilized`;
    });

    const isAll = computed(() => filter.value === 'all');
    const isCritical = computed(() => filter.value === 'critical');
    const isModerate = computed(() => filter.value === 'moderate');
    const isIntake = computed(() => stage.value === 'intake');
    const isSewing = computed(() => stage.value === 'sewing');
    const isReport = computed(() => stage.value === 'report');

    const wmTask = task(
      async (sig, q) => {
        await sleep(240, sig);
        const needle = q.trim().toLowerCase();
        if (!needle) return 'Type a watermark motif (anchor, crown, foolscap, horn, fleur).';
        const hit = WATERMARKS.find((w) => w.key.includes(needle) || w.text.toLowerCase().includes(needle));
        return hit ? hit.text : `No Briquet catalog match for "${q}".`;
      },
      { mode: 'latest', debounce: 200, initialData: WATERMARKS[0].text }
    );

    const wmAbortLabel = computed(() => `aborted: ${wmTask.abortedCount.value}`);

    const mountStage = (name, tpl) => {
      refs.stageHost.replaceChildren(tpl.content.cloneNode(true));
      stage.value = name;
    };

    mountStage('intake', refs.tplIntake);

    return {
      state: {
        visibleEntries,
        progressSummary,
        isAll,
        isCritical,
        isModerate,
        isIntake,
        isSewing,
        isReport,
        wmQuery,
        wmTask,
        wmAbortLabel,
      },
      actions: {
        setFilter(_ev, { args }) {
          if (args.sev) filter.value = args.sev;
        },
        toggleStabilized(ev, { key }) {
          const checked = Boolean(ev.currentTarget.checked);
          entries.update((list) =>
            list.map((e) => (e.id === key ? { ...e, stabilized: checked } : e))
          );
        },
        editNote(ev, { key }) {
          const val = ev.currentTarget.value;
          entries.update((list) =>
            list.map((e) => (e.id === key ? { ...e, note: val } : e))
          );
        },
        addLeafNote() {
          const id = `d${nextLeaf++}`;
          entries.update((list) => [
            ...list,
            { id, folioRef: `Folio M${nextLeaf}r`, severity: 'moderate', stabilized: false, note: 'New corner crease logged during collation.' },
          ]);
        },
        showIntake() {
          mountStage('intake', refs.tplIntake);
        },
        showSewing() {
          mountStage('sewing', refs.tplSewing);
        },
        showReport() {
          mountStage('report', refs.tplReport);
        },
        onWmInput(ev) {
          wmQuery.value = ev.currentTarget.value;
          void wmTask.run(wmQuery.value);
        },
      },
    };
  },
});

const FolioIntake = defineComponent({
  name: 'folio-intake',
  setup() {
    const cleaned = signal(false);
    const cleanLabel = computed(() =>
      cleaned.value ? 'Dry Surface Cleaning Logged' : 'Mark Dry Surface Cleaning Complete'
    );
    return {
      state: { cleaned, cleanLabel },
      actions: {
        toggleDryClean() {
          cleaned.update((v) => !v);
        },
      },
    };
  },
});

const FolioSewing = defineComponent({
  name: 'folio-sewing',
  setup() {
    const cords = signal(5);
    const cordsLabel = computed(() => `${cords.value} raised hemp cords`);
    return {
      state: { cordsLabel },
      actions: {
        incCords() {
          cords.update((n) => Math.min(7, n + 1));
        },
        decCords() {
          cords.update((n) => Math.max(3, n - 1));
        },
      },
    };
  },
});

const FolioReport = defineComponent({
  name: 'folio-report',
  setup() {
    const sealStamp = signal('BENCH SEAL #409-B · ARCHIVAL STABLE');
    return { state: { sealStamp }, actions: {} };
  },
});

const ScionInspector = createInspectorComponent(() => appRef);
const ScionSourceViewer = createSourceViewerComponent({
  js: rawJs,
  html: rawHtml,
  css: rawCss,
  jsPath: 'demo/apps/folio/main.js',
  htmlPath: 'demo/apps/folio/index.html',
  cssPath: 'demo/apps/folio/folio.sf.css',
});

appRef = createApp({
  components: [ConservationBench, FolioIntake, FolioSewing, FolioReport, ScionInspector, ScionSourceViewer],
}).start();
