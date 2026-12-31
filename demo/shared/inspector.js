/**
 * Shared ScionJS Live Inspector & Source Viewer Components
 * Used across the main landing page and all 10 sub-apps.
 * Zero innerHTML, zero inline style manipulation.
 */

import { computed, defineComponent, signal } from 'scionjs';

export function createInspectorComponent(getApp) {
  return defineComponent({
    name: 'scion-inspector',
    refs: {
      dialog: { tag: 'dialog' },
    },
    setup({ refs, sleep }) {
      const statsText = signal('0 contracts · 0 instances · 0 diagnostics');
      const instances = signal([]);
      const rawJson = signal('{}');
      const copyLabel = signal('Copy JSON');
      const hasDiagnostics = signal(false);
      const diagnosticSummary = signal('0 contract issues');

      const refresh = () => {
        const app = getApp();
        if (!app) return;
        const snap = app.inspect();
        const totalBindings = snap.instances.reduce((sum, inst) => sum + inst.bindingsCount, 0);
        statsText.value = `${snap.stats.registeredComponents} contracts · ${snap.stats.mountedInstances} mounted · ${totalBindings} bindings`;
        hasDiagnostics.value = snap.stats.diagnosticCount > 0;
        diagnosticSummary.value =
          snap.stats.diagnosticCount === 0
            ? '0 contract errors'
            : `${snap.stats.diagnosticCount} diagnostic(s)`;
        instances.value = snap.instances.map((inst) => ({
          id: inst.id,
          component: inst.component,
          element: inst.element,
          bindingsLabel: `${inst.bindingsCount} bindings`,
          stateKeys: Object.keys(inst.state).join(', ') || '(none)',
          actionsList: inst.actions.join(', ') || '(none)',
          listsLabel:
            inst.lists.length > 0
              ? inst.lists.map((l) => `${l.listPath}[${l.keys.length}]`).join(', ')
              : 'none',
        }));
        rawJson.value = JSON.stringify(snap, null, 2);
      };

      const isEmpty = computed(() => instances.value.length === 0);

      return {
        state: {
          statsText,
          instances,
          rawJson,
          copyLabel,
          hasDiagnostics,
          diagnosticSummary,
          isEmpty,
        },
        actions: {
          open() {
            refresh();
            if (!refs.dialog.open) refs.dialog.showModal();
          },
          close() {
            if (refs.dialog.open) refs.dialog.close();
          },
          backdropClose(ev) {
            if (ev.target === refs.dialog) refs.dialog.close();
          },
          refresh() {
            refresh();
          },
          async copyJson() {
            try {
              await navigator.clipboard.writeText(rawJson.value);
              copyLabel.value = 'Copied!';
              await sleep(1600);
              copyLabel.value = 'Copy JSON';
            } catch {
              copyLabel.value = 'Unavailable';
            }
          },
        },
      };
    },
  });
}

export function createSourceViewerComponent(sources) {
  return defineComponent({
    name: 'scion-source-viewer',
    refs: {
      dialog: { tag: 'dialog' },
    },
    setup({ refs, sleep }) {
      const tab = signal('js');
      const copyLabel = signal('Copy Active File');

      const activeCode = computed(() => {
        if (tab.value === 'html') return sources.html;
        if (tab.value === 'css') return sources.css;
        return sources.js;
      });

      const activeFilename = computed(() => {
        if (tab.value === 'html') return sources.htmlPath;
        if (tab.value === 'css') return sources.cssPath;
        return sources.jsPath;
      });

      const activeMetrics = computed(() => {
        const lines = activeCode.value.trim().split('\n').length;
        return `${lines} lines · zero innerHTML · zero inline styles`;
      });

      const isJs = computed(() => tab.value === 'js');
      const isHtml = computed(() => tab.value === 'html');
      const isCss = computed(() => tab.value === 'css');

      return {
        state: {
          tab,
          activeCode,
          activeFilename,
          activeMetrics,
          copyLabel,
          isJs,
          isHtml,
          isCss,
        },
        actions: {
          open() {
            if (!refs.dialog.open) refs.dialog.showModal();
          },
          close() {
            if (refs.dialog.open) refs.dialog.close();
          },
          backdropClose(ev) {
            if (ev.target === refs.dialog) refs.dialog.close();
          },
          selectTab(_ev, { args }) {
            if (args.tab === 'js' || args.tab === 'html' || args.tab === 'css') {
              tab.value = args.tab;
            }
          },
          async copyActive() {
            try {
              await navigator.clipboard.writeText(activeCode.value);
              copyLabel.value = 'Copied!';
              await sleep(1600);
              copyLabel.value = 'Copy Active File';
            } catch {
              copyLabel.value = 'Unavailable';
            }
          },
        },
      };
    },
  });
}
