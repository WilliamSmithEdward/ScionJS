/**
 * Strict compile-time TypeScript inference tests (checked by `npm run typecheck`).
 */
import {
  computed,
  createApp,
  defineComponent,
  event,
  prop,
  signal,
  type ReadonlySignal,
  type Signal,
} from 'scionjs';

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
function assertType<T extends true>(_v?: T): void {}

const TypedPanel = defineComponent({
  name: 'typed-panel',
  props: {
    title: prop.string(),
    count: prop.number({ default: 1 }),
    mode: prop.enum(['fast', 'safe'], { default: 'fast' }),
    note: prop.string({ optional: true }),
    tags: prop.array<string>({ default: [] }),
  },
  refs: {
    dialog: { tag: 'dialog' },
    input: { tag: 'input', optional: true },
  },
  events: {
    saved: event<{ id: string; count: number }>(),
    cleared: event(),
  },
  setup({ props, refs, task, emit, on }) {
    assertType<AssertEqual<typeof props.title, string>>(true);
    assertType<AssertEqual<typeof props.count, number>>(true);
    assertType<AssertEqual<typeof props.mode, 'fast' | 'safe'>>(true);
    assertType<AssertEqual<typeof props.note, string | undefined>>(true);
    assertType<AssertEqual<typeof props.tags, string[]>>(true);

    assertType<AssertEqual<typeof refs.dialog, HTMLDialogElement>>(true);
    assertType<AssertEqual<typeof refs.input, HTMLInputElement | null>>(true);
    void refs;

    const active = signal(false);
    const label = computed(() => `${props.title}:${props.count}`);
    assertType<AssertEqual<typeof active, Signal<boolean>>>(true);
    assertType<AssertEqual<typeof label, ReadonlySignal<string>>>(true);

    const loader = task(
      async (_sig, query: string) => ({ query, hits: 3 }),
      { mode: 'latest', initialData: { query: '', hits: 0 } }
    );
    assertType<AssertEqual<typeof loader.data, ReadonlySignal<{ query: string; hits: number }>>>(
      true
    );

    const nullableLoader = task(async (_sig, id: number) => `item-${id}`);
    assertType<AssertEqual<typeof nullableLoader.data, ReadonlySignal<string | undefined>>>(true);
    void nullableLoader;

    on(window, 'keydown', (ev) => {
      assertType<AssertEqual<typeof ev, KeyboardEvent>>(true);
      void ev;
    });

    emit('saved', { id: '1', count: props.count });
    emit('cleared');

    return {
      state: { active, label, loader },
      actions: {
        async run() {
          await loader.run('hello');
        },
      },
    };
  },
});

const app = createApp({ components: [TypedPanel] });
void app;
