import './terra.sf.css';
import rawCss from './terra.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

function buildWavePoints(amplitude, phase) {
  const pts = [];
  for (let x = 0; x <= 200; x += 8) {
    const env = Math.sin((x / 200) * Math.PI);
    const y = 25 + Math.sin(x * 0.24 + phase) * amplitude * env;
    pts.push(`${x},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

const INITIAL_STATIONS = [
  { id: 'st1', code: 'KRA-01', site: 'Krafla Caldera', amp: 6, phase: 0.4 },
  { id: 'st2', code: 'GRV-02', site: 'Grindavik Ridge', amp: 14, phase: 1.2 },
  { id: 'st3', code: 'HEK-03', site: 'Hekla North Flank', amp: 5, phase: 2.1 },
  { id: 'st4', code: 'KAT-04', site: 'Katla Ice Cap', amp: 9, phase: 0.9 },
  { id: 'st5', code: 'BAR-05', site: 'Bardarbunga Rim', amp: 11, phase: 1.7 },
  { id: 'st6', code: 'ASK-06', site: 'Askja Fumarole', amp: 4, phase: 2.8 },
];

const INITIAL_EVENTS = [
  { id: 'ev1', region: 'Grindavik Dike North', mag: 3.8, depthKm: 4.2, utc: '14:12:08 UTC', seq: 1 },
  { id: 'ev2', region: 'Bardarbunga Rim', mag: 2.9, depthKm: 7.5, utc: '14:09:44 UTC', seq: 2 },
  { id: 'ev3', region: 'Katla Subglacial', mag: 2.4, depthKm: 2.1, utc: '14:05:19 UTC', seq: 3 },
  { id: 'ev4', region: 'Krafla Fault Zone', mag: 1.8, depthKm: 5.8, utc: '13:58:02 UTC', seq: 4 },
  { id: 'ev5', region: 'Hekla South Rift', mag: 3.2, depthKm: 6.1, utc: '13:51:37 UTC', seq: 5 },
];

const SeismicStation = defineComponent({
  name: 'seismic-station',
  refs: {
    subHost: { tag: 'div' },
    tplBorehole: { tag: 'template' },
    tplPlume: { tag: 'template' },
  },
  setup({ refs, task, sleep }) {
    let evSeq = 6;
    const rawStations = signal(INITIAL_STATIONS);
    const events = signal(INITIAL_EVENTS);
    const minMagTenths = signal(15);
    const sortByMag = signal(true);
    const activeSub = signal('borehole');

    const stations = computed(() =>
      rawStations.value.map((s) => ({
        ...s,
        points: buildWavePoints(s.amp, s.phase),
        peakLabel: `${(s.amp * 0.25).toFixed(2)} mm/s`,
        elevated: s.amp >= 14,
      }))
    );

    const minMagLabel = computed(() => `Mw ${(minMagTenths.value / 10).toFixed(1)}+`);
    const sortLabel = computed(() => (sortByMag.value ? 'Sort: Latest UTC' : 'Sort: Magnitude'));

    const visibleEvents = computed(() => {
      const floor = minMagTenths.value / 10;
      const filtered = events.value.filter((e) => e.mag >= floor);
      const sorted = [...filtered].sort((a, b) =>
        sortByMag.value ? b.mag - a.mag : b.seq - a.seq
      );
      return sorted.map((e) => ({
        ...e,
        magLabel: `Mw ${e.mag.toFixed(1)}`,
        depthTime: `Depth ${e.depthKm} km · ${e.utc}`,
        band: e.mag >= 3.5 ? 'high' : e.mag >= 2.5 ? 'med' : 'low',
      }));
    });

    const triangulateTask = task(
      async (sig) => {
        await sleep(560, sig);
        const hottest = rawStations
          .peek()
          .reduce((best, s) => (s.amp > best.amp ? s : best), rawStations.peek()[0]);
        return `Triangulated near ${hottest.site} (${hottest.code}) · Depth 4.4 km ± 0.3 km · 6/6 P-wave locks`;
      },
      { mode: 'latest', initialData: 'Awaiting P-wave triangulation trigger.' }
    );

    const isBorehole = computed(() => activeSub.value === 'borehole');
    const isPlume = computed(() => activeSub.value === 'plume');

    const swapSub = (name, tpl) => {
      refs.subHost.replaceChildren(tpl.content.cloneNode(true));
      activeSub.value = name;
    };
    swapSub('borehole', refs.tplBorehole);

    return {
      state: {
        stations,
        minMagTenths,
        minMagLabel,
        sortLabel,
        visibleEvents,
        triangulateTask,
        isBorehole,
        isPlume,
      },
      actions: {
        pingStation(_ev, { key }) {
          rawStations.update((list) =>
            list.map((s) =>
              s.id === key
                ? { ...s, amp: s.amp >= 18 ? 6 : s.amp + 6, phase: s.phase + 0.9 }
                : s
            )
          );
        },
        injectSwarm() {
          const picked = rawStations.peek()[evSeq % rawStations.peek().length];
          rawStations.update((list) =>
            list.map((s) =>
              s.id === picked.id
                ? { ...s, amp: 19, phase: s.phase + 1.3 }
                : { ...s, amp: Math.max(4, s.amp - 2), phase: s.phase + 0.5 }
            )
          );
          const mag = Number((2.2 + ((evSeq * 7) % 21) / 10).toFixed(1));
          events.update((list) => [
            {
              id: `ev${evSeq}`,
              region: `${picked.site} Swarm`,
              mag,
              depthKm: Number((2.4 + (evSeq % 5)).toFixed(1)),
              utc: new Date().toISOString().slice(11, 19) + ' UTC',
              seq: evSeq++,
            },
            ...list,
          ]);
        },
        triangulate() {
          void triangulateTask.run();
        },
        setMinMag(ev) {
          minMagTenths.value = Number(ev.currentTarget.value);
        },
        toggleSort() {
          sortByMag.update((v) => !v);
        },
        swapBorehole() {
          swapSub('borehole', refs.tplBorehole);
        },
        swapPlume() {
          swapSub('plume', refs.tplPlume);
        },
      },
    };
  },
});

const TerraBorehole = defineComponent({
  name: 'terra-borehole',
  setup() {
    const tempC = signal(284);
    const tempLabel = computed(() => `${tempC.value} °C`);
    return {
      state: { tempLabel },
      actions: {
        sampleDepth() {
          tempC.update((t) => (t >= 312 ? 276 : t + 7));
        },
      },
    };
  },
});

const TerraPlume = defineComponent({
  name: 'terra-plume',
  setup() {
    const flux = signal(420);
    const fluxLabel = computed(() => `${flux.value} t/day`);
    return {
      state: { fluxLabel },
      actions: {
        zeroSensor() {
          flux.update((v) => (v <= 180 ? 460 : v - 65));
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
  jsPath: 'demo/apps/terra/main.js',
  htmlPath: 'demo/apps/terra/index.html',
  cssPath: 'demo/apps/terra/terra.sf.css',
});

appRef = createApp({
  components: [SeismicStation, TerraBorehole, TerraPlume, ScionInspector, ScionSourceViewer],
}).start();
