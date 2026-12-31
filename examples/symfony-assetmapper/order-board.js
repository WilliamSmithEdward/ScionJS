/**
 * Symfony AssetMapper companion controller for order-board.html.twig.
 * Import directly from assets/app.js with zero build step.
 */

import { computed, createApp, defineComponent, prop, signal } from 'scionjs';

export const OrderBoard = defineComponent({
  name: 'order-board',
  props: {
    endpoint: prop.string(),
    initialOrders: prop.array({ default: [] }),
  },
  refs: {
    searchInput: { tag: 'input' },
  },
  setup({ props, task }) {
    const query = signal('');
    const orders = signal(props.initialOrders);

    const search = task(
      async (signal, q) => {
        const res = await fetch(`${props.endpoint}?q=${encodeURIComponent(q)}`, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        orders.value = payload.orders ?? [];
        return orders.peek();
      },
      { mode: 'latest', debounce: 200, initialData: props.initialOrders, keepPrevious: true }
    );

    const visibleOrders = computed(() => orders.value);
    const statusLine = computed(() =>
      search.pending.value
        ? 'Searching orders...'
        : `${visibleOrders.value.length} order(s) loaded`
    );

    return {
      state: { query, search, visibleOrders, statusLine },
      actions: {
        onSearch(ev) {
          query.value = ev.currentTarget.value;
          void search.run(query.value);
        },
      },
    };
  },
});

if (typeof document !== 'undefined') {
  createApp({ components: [OrderBoard] }).start();
}
