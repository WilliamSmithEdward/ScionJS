import './atelier.sf.css';
import rawCss from './atelier.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const GLAZE_PRESETS = {
  majolica: { silica: 58, alumina: 9, oxide: 8, finish: 'majolica' },
  celadon: { silica: 66, alumina: 12, oxide: 3, finish: 'celadon' },
  sienna: { silica: 52, alumina: 11, oxide: 10, finish: 'sienna' },
  matte: { silica: 44, alumina: 18, oxide: 1, finish: 'matte' },
};

const KilnBench = defineComponent({
  name: 'kiln-bench',
  setup({ task, sleep }) {
    let segCounter = 6;
    const rawSegments = signal([
      { id: 'seg-1', label: 'Water-Smoke Candling', rateCph: 60, targetC: 120, holdMin: 30 },
      { id: 'seg-2', label: 'Quartz Inversion Climb', rateCph: 110, targetC: 600, holdMin: 15 },
      { id: 'seg-3', label: 'Bisque Oxidation', rateCph: 140, targetC: 995, holdMin: 20 },
      { id: 'seg-4', label: 'Cone 6 Glaze Peak', rateCph: 95, targetC: 1222, holdMin: 25 },
      { id: 'seg-5', label: 'Controlled Crystal Cool', rateCph: 80, targetC: 760, holdMin: 40 },
    ]);

    const segments = computed(() => {
      const list = rawSegments.value;
      const peakC = Math.max(...list.map((s) => s.targetC), 0);
      return list.map((seg, idx) => ({
        ...seg,
        stepNum: `0${idx + 1}`.slice(-2),
        rateLabel: `${seg.rateCph}°C/hr · hold ${seg.holdMin}m`,
        isPeak: seg.targetC === peakC && peakC >= 1100,
      }));
    });

    const scheduleSummary = computed(() => `${rawSegments.value.length} ramp stages`);
    const peakTemp = computed(() =>
      rawSegments.value.reduce((mx, s) => Math.max(mx, Number(s.targetC) || 0), 0)
    );
    const coneEstimate = computed(() => {
      const p = peakTemp.value;
      if (p >= 1260) return `Cone 9 (${p}°C High Fire)`;
      if (p >= 1200) return `Cone 6 (${p}°C Mid-Fire Stoneware)`;
      if (p >= 1060) return `Cone 04 (${p}°C Earthenware)`;
      return `Low Bisque (${p}°C)`;
    });
    const totalHours = computed(() => {
      let hours = 0;
      let prevC = 22;
      for (const seg of rawSegments.value) {
        hours += Math.abs(seg.targetC - prevC) / Math.max(20, seg.rateCph) + seg.holdMin / 60;
        prevC = seg.targetC;
      }
      return `${hours.toFixed(1)} hrs`;
    });

    // Glaze chemistry signals
    const silica = signal(58);
    const alumina = signal(9);
    const oxide = signal(8);
    const presetFinish = signal('majolica');

    const silicaPct = computed(() => `${silica.value}%`);
    const aluminaPct = computed(() => `${alumina.value}%`);
    const oxidePct = computed(() => `${oxide.value}%`);
    const siAlRatio = computed(() => (silica.value / Math.max(1, alumina.value)).toFixed(2));
    const surfaceVerdict = computed(() => {
      const ratio = silica.value / Math.max(1, alumina.value);
      if (ratio >= 7.2) return 'High-Gloss Fluid';
      if (ratio >= 5.2) return 'Gloss Majolica';
      if (ratio >= 3.8) return 'Satin Silky Matte';
      return 'Dry Stony Matte';
    });
    const crazingFit = computed(() =>
      silica.value >= 54 ? 'Low expansion (compression fit)' : 'Elevated crazing risk'
    );
    const finishKey = computed(() => {
      const ratio = silica.value / Math.max(1, alumina.value);
      if (ratio < 3.8) return 'matte';
      if (oxide.value <= 4) return 'celadon';
      return presetFinish.value;
    });

    // Drop-locked witness cone firing task
    const fireProgress = signal(0);
    const chamberTemp = signal(22);

    const coneTest = task(
      async (sig) => {
        const target = peakTemp.peek() || 1220;
        fireProgress.value = 0;
        for (let step = 1; step <= 10; step += 1) {
          await sleep(160, sig);
          fireProgress.value = step * 10;
          chamberTemp.value = Math.round(22 + ((target - 22) * step) / 10);
        }
        return `Cone bent cleanly at ${target}°C (${surfaceVerdict.peek()})`;
      },
      { mode: 'drop', initialData: 'Kiln cold and latched. Ready for witness cone run.' }
    );

    const chamberTempLabel = computed(() =>
      coneTest.pending.value ? `Firing · ${chamberTemp.value} °C` : `Chamber · ${chamberTemp.value} °C`
    );
    const chamberState = computed(() => {
      if (coneTest.pending.value) return 'firing';
      if (coneTest.resolved.value) return 'complete';
      return 'idle';
    });
    const fireStats = computed(
      () => `runs: ${coneTest.runCount.value} · aborted: ${coneTest.abortedCount.value}`
    );

    return {
      state: {
        segments,
        scheduleSummary,
        coneEstimate,
        totalHours,
        silica,
        alumina,
        oxide,
        silicaPct,
        aluminaPct,
        oxidePct,
        siAlRatio,
        surfaceVerdict,
        crazingFit,
        finishKey,
        fireProgress,
        coneTest,
        chamberTempLabel,
        chamberState,
        fireStats,
      },
      actions: {
        addSegment() {
          const id = `seg-${segCounter++}`;
          rawSegments.update((list) => [
            ...list,
            { id, label: `Custom Soak #${segCounter - 1}`, rateCph: 100, targetC: 1120, holdMin: 15 },
          ]);
        },
        updateTemp(ev, { key }) {
          const next = Number(ev.currentTarget.value);
          if (!Number.isFinite(next)) return;
          rawSegments.update((list) =>
            list.map((s) => (s.id === key ? { ...s, targetC: next } : s))
          );
        },
        moveUp(_ev, { key }) {
          rawSegments.update((list) => {
            const idx = list.findIndex((s) => s.id === key);
            if (idx <= 0) return list;
            const copy = [...list];
            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
            return copy;
          });
        },
        moveDown(_ev, { key }) {
          rawSegments.update((list) => {
            const idx = list.findIndex((s) => s.id === key);
            if (idx === -1 || idx >= list.length - 1) return list;
            const copy = [...list];
            [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
            return copy;
          });
        },
        removeSegment(_ev, { key }) {
          rawSegments.update((list) => (list.length > 1 ? list.filter((s) => s.id !== key) : list));
        },
        applyPreset(_ev, { args }) {
          const p = GLAZE_PRESETS[args.preset];
          if (!p) return;
          silica.value = p.silica;
          alumina.value = p.alumina;
          oxide.value = p.oxide;
          presetFinish.value = p.finish;
        },
        setSilica(ev) {
          silica.value = Number(ev.currentTarget.value);
        },
        setAlumina(ev) {
          alumina.value = Number(ev.currentTarget.value);
        },
        setOxide(ev) {
          oxide.value = Number(ev.currentTarget.value);
        },
        fireKiln() {
          void coneTest.run();
        },
        abortKiln() {
          coneTest.cancel();
          chamberTemp.value = 180;
          fireProgress.value = 0;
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
  jsPath: 'demo/apps/atelier/main.js',
  htmlPath: 'demo/apps/atelier/index.html',
  cssPath: 'demo/apps/atelier/atelier.sf.css',
});

appRef = createApp({
  components: [KilnBench, ScionInspector, ScionSourceViewer],
}).start();
