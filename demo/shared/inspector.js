/**
 * Live ScionJS Runtime Inspector Dialog Component
 * Reads app.inspect() with zero innerHTML and zero inline styles.
 */

import { computed, defineComponent, signal } from 'scionjs';

export function createInspectorComponent(getApp) {
  return defineComponent({
    name: 'scion-inspector',
    refs: {
      dialog: { tag: 'dialog' },
    },
    setup({ refs, sleep }) {
      const statsText = signal('0 contracts · 0 mounted · 0 bindings');
      const instances = signal([]);
      const rawJson = signal('{}');
      const copyLabel = signal('Copy JSON');
      const diagnosticSummary = signal('0 contract errors');

      const refresh = () => {
        const app = getApp();
        if (!app) return;
        const snap = app.inspect();
        const totalBindings = snap.instances.reduce((sum, inst) => sum + inst.bindingsCount, 0);
        statsText.value = `${snap.stats.registeredComponents} contracts · ${snap.stats.mountedInstances} mounted · ${totalBindings} bindings`;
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
