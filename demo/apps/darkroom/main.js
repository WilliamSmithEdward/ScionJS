import './darkroom.sf.css';
import rawCss from './darkroom.sf.css?raw';
import rawHtml from './index.html?raw';
import rawJs from './main.js?raw';
import { computed, createApp, defineComponent, signal } from 'scionjs';
import { createInspectorComponent, createSourceViewerComponent } from '../../shared/inspector.js';

let appRef = null;

const APERTURES = ['f/4', 'f/5.6', 'f/8', 'f/11', 'f/16'];
const BATH_STAGES = [
  { id: 'dev', stage: '01 · Dektol 1+2 Developer (20°C)' },
  { id: 'stop', stage: '02 · Citric Acid Stop Bath' },
  { id: 'fix', stage: '03 · Rapid Ammonium Fixer' },
  { id: 'wash', stage: '04 · Archival Siphon Wash' },
];

const SafelightBar = defineComponent({
  name: 'safelight-bar',
  setup() {
    const isDaylight = signal(false);
    const lampLabel = computed(() => (isDaylight.value ? 'Daylight Lightbox' : 'OC Safelight'));

    return {
      state: { isDaylight, lampLabel },
      actions: {
        toggleLamp() {
          isDaylight.update((v) => !v);
          document.documentElement.setAttribute(
            'data-theme',
            isDaylight.peek() ? 'light' : 'dark'
          );
        },
      },
    };
  },
});

const DarkroomLab = defineComponent({
  name: 'darkroom-lab',
  setup({ task, sleep }) {
    const frames = signal([
      { id: 'f01', frameNo: '01A', subject: 'Rain on Tram Glass', baseSec: 8, grade: 'Grade 3', keeper: true },
      { id: 'f02', frameNo: '02A', subject: 'Harbor Crane Fog', baseSec: 12, grade: 'Grade 2.5', keeper: true },
      { id: 'f03', frameNo: '03A', subject: 'Baker Flour Hands', baseSec: 6, grade: 'Grade 3.5', keeper: false },
      { id: 'f04', frameNo: '04A', subject: 'Subway Tile Escalator', baseSec: 14, grade: 'Grade 4', keeper: true },
      { id: 'f05', frameNo: '05A', subject: 'Courtyard Shadows', baseSec: 10, grade: 'Grade 2', keeper: false },
      { id: 'f06', frameNo: '06A', subject: 'Night Diner Neon', baseSec: 16, grade: 'Grade 3', keeper: true },
    ]);
    const keepersOnly = signal(false);
    const selectedId = signal('f01');
    const apertureIdx = signal(2); // f/8
    const contrastGrade = signal(3);

    const visibleFrames = computed(() =>
      frames.value
        .filter((f) => !keepersOnly.value || f.keeper)
        .map((f) => ({
          ...f,
          selected: f.id === selectedId.value,
          exposure: `${f.baseSec}s base`,
          keeperLabel: f.keeper ? '★ Keeper' : 'Mark Keeper',
        }))
    );

    const keeperCount = computed(() => {
      const n = frames.value.filter((f) => f.keeper).length;
      return `${n} of ${frames.value.length} keepers`;
    });

    const activeFrame = computed(
      () => frames.value.find((f) => f.id === selectedId.value) ?? frames.value[0]
    );

    const apertureLabel = computed(() => APERTURES[apertureIdx.value] ?? 'f/8');
    const filterLabel = computed(() => `Ilford Filter #${contrastGrade.value}`);
    const computedSeconds = computed(() => {
      const stopFactor = Math.pow(2, apertureIdx.value - 2);
      const gradeFactor = contrastGrade.value >= 4 ? 1.4 : 1;
      return `${(activeFrame.value.baseSec * stopFactor * gradeFactor).toFixed(1)} sec`;
    });

    const activeBathStage = signal('Trays Ready (20.0 °C)');
    const bathPct = signal(0);
    const bathLog = signal(
      BATH_STAGES.map((b) => ({ id: b.id, stage: b.stage, state: 'queued' }))
    );

    const bathTask = task(
      async (sig, stageObj) => {
        activeBathStage.value = stageObj.stage;
        bathLog.update((list) =>
          list.map((row) => (row.id === stageObj.id ? { ...row, state: 'agitating' } : row))
        );
        sig.addEventListener('abort', () => {
          bathLog.update((list) =>
            list.map((row) => (row.id === stageObj.id ? { ...row, state: 'aborted' } : row))
          );
        });
        for (let i = 1; i <= 4; i += 1) {
          await sleep(140, sig);
          bathPct.value = i * 25;
        }
        bathLog.update((list) =>
          list.map((row) => (row.id === stageObj.id ? { ...row, state: 'complete' } : row))
        );
        return stageObj.stage;
      },
      { mode: 'enqueue', initialData: 'Idle' }
    );

    return {
      state: {
        keepersOnly,
        visibleFrames,
        keeperCount,
        activeFrame,
        apertureIdx,
        apertureLabel,
        contrastGrade,
        filterLabel,
        computedSeconds,
        activeBathStage,
        bathPct,
        bathTask,
        bathLog,
      },
      actions: {
        toggleKeepersOnly() {
          keepersOnly.update((v) => !v);
        },
        selectFrame(_ev, { key }) {
          if (key) selectedId.value = key;
        },
        toggleKeeper(_ev, { key }) {
          frames.update((list) =>
            list.map((f) => (f.id === key ? { ...f, keeper: !f.keeper } : f))
          );
        },
        setAperture(ev) {
          apertureIdx.value = Number(ev.currentTarget.value);
        },
        setContrast(ev) {
          contrastGrade.value = Number(ev.currentTarget.value);
        },
        runFullProcess() {
          bathPct.value = 0;
          bathLog.value = BATH_STAGES.map((b) => ({ id: b.id, stage: b.stage, state: 'waiting' }));
          for (const stageObj of BATH_STAGES) {
            void bathTask.run(stageObj);
          }
        },
        abortProcess() {
          bathTask.cancel();
          bathPct.value = 0;
          activeBathStage.value = 'Trays Drained (Aborted)';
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
  jsPath: 'demo/apps/darkroom/main.js',
  htmlPath: 'demo/apps/darkroom/index.html',
  cssPath: 'demo/apps/darkroom/darkroom.sf.css',
});

appRef = createApp({
  components: [SafelightBar, DarkroomLab, ScionInspector, ScionSourceViewer],
}).start();
