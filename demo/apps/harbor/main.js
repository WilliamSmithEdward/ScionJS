import './harbor.sf.css';
import rawCss from './harbor.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const BUOY_REPORTS = {
  skagerrak: 'N-14 Skagerrak · Tide +1.8m Rising · Wind WNW 22 kt · Swell 2.4m · Visibility 7 nm',
  faroe: 'W-08 Faroe Bank · Tide +0.6m Ebb · Wind NW 31 kt · Swell 4.1m · Visibility 4 nm',
  dogger: 'S-03 Dogger Shoal · Tide +2.1m High · Wind SW 14 kt · Swell 1.3m · Visibility 11 nm',
};

const LockConsole = defineComponent({
  name: 'lock-console',
  setup({ task, sleep }) {
    const levelPct = signal(0); // 0 = 2.0m low sea level, 100 = 10.0m high canal level
    const lowerOpen = signal(true);
    const upperOpen = signal(false);
    const activeBuoy = signal('skagerrak');
    const clearedCount = signal(4);

    const vessels = signal([
      { id: 'v1', callsign: 'MV-412', name: 'Nordic Skua', meta: '92m Coaster · Draft 4.2m · Inbound' },
      { id: 'v2', callsign: 'CG-09', name: 'Kystvakt Tor', meta: '64m Patrol · Draft 3.6m · Priority' },
      { id: 'v3', callsign: 'MV-788', name: 'Bergen Fjord', meta: '110m Bulk · Draft 5.1m · Inbound' },
      { id: 'v4', callsign: 'SV-204', name: 'Skagen Pilot', meta: '28m Pilot · Draft 2.4m · Outbound' },
    ]);

    const sluiceTask = task(
      async (sig, targetPct) => {
        const start = levelPct.peek();
        for (let step = 1; step <= 8; step += 1) {
          await sleep(110, sig);
          levelPct.value = Math.round(start + ((targetPct - start) * step) / 8);
        }
        return targetPct === 100 ? 'Chamber equalized at 10.0m' : 'Chamber drained to 2.0m';
      },
      { mode: 'drop', initialData: 'Culverts seated' }
    );

    const vhfTask = task(
      async (sig, buoyKey) => {
        await sleep(520, sig);
        return BUOY_REPORTS[buoyKey] ?? 'No signal';
      },
      { mode: 'latest', initialData: BUOY_REPORTS.skagerrak }
    );

    const lowerState = computed(() => (lowerOpen.value ? 'open' : 'sealed'));
    const upperState = computed(() => (upperOpen.value ? 'open' : 'sealed'));
    const lowerActionLabel = computed(() => (lowerOpen.value ? 'Seal Sea Gate' : 'Open Sea Gate'));
    const upperActionLabel = computed(() =>
      upperOpen.value ? 'Seal Canal Gate' : 'Open Canal Gate'
    );

    // Physical hydraulic interlock invariants
    const canToggleLower = computed(
      () => !sluiceTask.pending.value && !upperOpen.value && levelPct.value === 0
    );
    const canToggleUpper = computed(
      () => !sluiceTask.pending.value && !lowerOpen.value && levelPct.value === 100
    );
    const canFill = computed(
      () => !sluiceTask.pending.value && !lowerOpen.value && !upperOpen.value && levelPct.value < 100
    );
    const canDrain = computed(
      () => !sluiceTask.pending.value && !lowerOpen.value && !upperOpen.value && levelPct.value > 0
    );
    const canDispatchVessel = computed(
      () => vessels.value.length > 0 && (lowerOpen.value || upperOpen.value)
    );

    const waterLevelLabel = computed(
      () => `HEAD: ${(2 + (levelPct.value / 100) * 8).toFixed(1)} m`
    );
    const interlockNotice = computed(() => {
      if (sluiceTask.pending.value) return 'CULVERT FLOW ACTIVE (GATES LOCKED)';
      if (lowerOpen.value) return 'SEA GATE OPEN · SEAL TO FILL';
      if (upperOpen.value) return 'CANAL GATE OPEN · SEAL TO DRAIN';
      return 'BOTH GATES SEALED · CULVERTS ARMED';
    });
    const passageHint = computed(() =>
      canDispatchVessel.value
        ? 'Gate open: ready to pass lead vessel through chamber.'
        : 'Open either Sea Gate or Canal Gate to clear the lead vessel.'
    );
    const transitsCompleted = computed(() => `Lock transits logged this watch: ${clearedCount.value}`);
    const vhfStats = computed(
      () => `status: ${vhfTask.status.value} · aborted: ${vhfTask.abortedCount.value}`
    );

    const isSkagerrak = computed(() => activeBuoy.value === 'skagerrak');
    const isFaroe = computed(() => activeBuoy.value === 'faroe');
    const isDogger = computed(() => activeBuoy.value === 'dogger');

    // Pure SVG geometry attributes for the hydraulic lock schematic
    const waterHeight = computed(() => Math.round(24 + (levelPct.value / 100) * 40));
    const waterY = computed(() => 88 - waterHeight.value);
    const lowerGateY = computed(() => (lowerOpen.value ? -52 : 16));
    const upperGateY = computed(() => (upperOpen.value ? -52 : 16));

    return {
      state: {
        levelPct,
        lowerState,
        upperState,
        lowerActionLabel,
        upperActionLabel,
        canToggleLower,
        canToggleUpper,
        canFill,
        canDrain,
        canDispatchVessel,
        waterLevelLabel,
        interlockNotice,
        passageHint,
        transitsCompleted,
        sluiceTask,
        vhfTask,
        vhfStats,
        vessels,
        isSkagerrak,
        isFaroe,
        isDogger,
        waterHeight,
        waterY,
        lowerGateY,
        upperGateY,
      },
      actions: {
        toggleLowerGate() {
          if (canToggleLower.peek()) lowerOpen.update((v) => !v);
        },
        toggleUpperGate() {
          if (canToggleUpper.peek()) upperOpen.update((v) => !v);
        },
        fillChamber() {
          if (canFill.peek()) void sluiceTask.run(100);
        },
        drainChamber() {
          if (canDrain.peek()) void sluiceTask.run(0);
        },
        pollBuoy(_ev, { args }) {
          if (!args.buoy) return;
          activeBuoy.value = args.buoy;
          void vhfTask.run(args.buoy);
        },
        promoteVessel(_ev, { key }) {
          vessels.update((list) => {
            const idx = list.findIndex((v) => v.id === key);
            if (idx <= 0) return list;
            return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
          });
        },
        clearLeadVessel() {
          if (!canDispatchVessel.peek()) return;
          vessels.update((list) => list.slice(1));
          clearedCount.update((n) => n + 1);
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
  jsPath: 'demo/apps/harbor/main.js',
  htmlPath: 'demo/apps/harbor/index.html',
  cssPath: 'demo/apps/harbor/harbor.sf.css',
});

appRef = createApp({
  components: [LockConsole, ScionInspector, ScionSourceViewer],
}).start();
