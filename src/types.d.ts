/**
 * ScionJS Strict TypeScript Declarations (Zero `any`)
 * Compatible with TypeScript 5+ (`const` type parameters), NodeNext, Bundler, and JSDoc `@ts-check`.
 */

export type EqualityFn<T> = (a: T, b: T) => boolean;

export interface ReadonlySignal<T> {
  readonly value: T;
  peek(): T;
}

export interface Signal<T> extends ReadonlySignal<T> {
  value: T;
  update(updater: (current: T) => T): T;
}

export interface SignalOptions<T> {
  equals?: EqualityFn<T>;
}

export interface DisposableCleanup {
  (): void;
  [Symbol.dispose](): void;
}

export function signal<T>(initialValue: T, options?: SignalOptions<T>): Signal<T>;
export function computed<T>(fn: () => T, options?: SignalOptions<T>): ReadonlySignal<T>;
export function effect(fn: () => void | (() => void)): DisposableCleanup;
export function batch<T>(fn: () => T): T;
export function flush(): void;
export function untracked<T>(fn: () => T): T;
export function isSignal(value: unknown): value is Signal<unknown>;
export function isComputed(value: unknown): value is ReadonlySignal<unknown>;
export function isReactive(value: unknown): value is ReadonlySignal<unknown>;

/* -------------------------------------------------------------------------- */
/* Component Contracts: Props, Refs, Events                                   */
/* -------------------------------------------------------------------------- */

export interface PropOptionsBase<T> {
  description?: string;
  validate?: (value: T) => boolean | string;
}

export interface PropOptionsRequired<T> extends PropOptionsBase<T> {
  optional?: false;
  default?: never;
}

export interface PropOptionsOptional<T> extends PropOptionsBase<T> {
  optional: true;
  default?: never;
}

export interface PropOptionsDefault<T> extends PropOptionsBase<T> {
  optional?: boolean;
  default: T | (() => T);
}

export interface PropDescriptor<T> {
  readonly type: 'string' | 'number' | 'boolean' | 'enum' | 'json' | 'array';
  readonly optional: boolean;
  readonly hasDefault: boolean;
  readonly defaultValue: unknown;
  readonly values: readonly string[] | null;
  readonly description: string | null;
  /** Phantom type brand for compile-time inference. */
  readonly __type: () => T;
}

export interface PropFactory {
  string(options?: PropOptionsRequired<string>): PropDescriptor<string>;
  string(options: PropOptionsDefault<string>): PropDescriptor<string>;
  string(options: PropOptionsOptional<string>): PropDescriptor<string | undefined>;

  number(options?: PropOptionsRequired<number>): PropDescriptor<number>;
  number(options: PropOptionsDefault<number>): PropDescriptor<number>;
  number(options: PropOptionsOptional<number>): PropDescriptor<number | undefined>;

  boolean(options?: PropOptionsRequired<boolean>): PropDescriptor<boolean>;
  boolean(options: PropOptionsDefault<boolean>): PropDescriptor<boolean>;
  boolean(options: PropOptionsOptional<boolean>): PropDescriptor<boolean | undefined>;

  enum<const V extends readonly [string, ...string[]]>(
    values: V,
    options?: PropOptionsRequired<V[number]>
  ): PropDescriptor<V[number]>;
  enum<const V extends readonly [string, ...string[]]>(
    values: V,
    options: PropOptionsDefault<V[number]>
  ): PropDescriptor<V[number]>;
  enum<const V extends readonly [string, ...string[]]>(
    values: V,
    options: PropOptionsOptional<V[number]>
  ): PropDescriptor<V[number] | undefined>;

  json<T = unknown>(options?: PropOptionsRequired<T>): PropDescriptor<T>;
  json<T = unknown>(options: PropOptionsDefault<T>): PropDescriptor<T>;
  json<T = unknown>(options: PropOptionsOptional<T>): PropDescriptor<T | undefined>;

  array<T = string>(options?: PropOptionsRequired<T[]>): PropDescriptor<T[]>;
  array<T = string>(options: PropOptionsDefault<T[]>): PropDescriptor<T[]>;
  array<T = string>(options: PropOptionsOptional<T[]>): PropDescriptor<T[] | undefined>;
}

export const prop: PropFactory;

export interface EventDescriptor<Detail = undefined> {
  readonly description: string | null;
  readonly __detail: () => Detail;
}

export function event(description?: string): EventDescriptor<undefined>;
export function event<Detail>(description?: string): EventDescriptor<Detail>;

export type PropSpecMap = Record<string, PropDescriptor<unknown>>;

export type InferProps<P extends PropSpecMap> = Readonly<{
  [K in keyof P]: P[K] extends PropDescriptor<infer T> ? T : never;
}>;

export type KnownTagName = keyof HTMLElementTagNameMap | keyof SVGElementTagNameMap;

export type ElementForTag<T extends string> = T extends keyof HTMLElementTagNameMap
  ? HTMLElementTagNameMap[T]
  : T extends keyof SVGElementTagNameMap
    ? SVGElementTagNameMap[T]
    : Element;

export type RefSpec =
  | KnownTagName
  | { readonly tag?: KnownTagName; readonly optional?: boolean };

export type RefSpecMap = Record<string, RefSpec>;

export type InferRef<S extends RefSpec> = S extends KnownTagName
  ? ElementForTag<S>
  : S extends { readonly tag: infer Tag extends KnownTagName; readonly optional: true }
    ? ElementForTag<Tag> | null
    : S extends { readonly tag: infer Tag extends KnownTagName }
      ? ElementForTag<Tag>
      : S extends { readonly optional: true }
        ? HTMLElement | null
        : HTMLElement;

export type InferRefs<R extends RefSpecMap> = {
  readonly [K in keyof R]: InferRef<R[K]>;
};

export type EventsSpec = readonly string[] | Record<string, EventDescriptor<unknown>>;

export type InferEmit<E extends EventsSpec> = E extends readonly (infer Name extends string)[]
  ? (
      eventName: Name,
      detail?: unknown,
      init?: Omit<CustomEventInit<unknown>, 'detail'>
    ) => CustomEvent<unknown>
  : E extends Record<string, EventDescriptor<unknown>>
    ? <K extends keyof E & string>(
        eventName: K,
        ...args: E[K] extends EventDescriptor<infer D>
          ? [D] extends [undefined]
            ? [detail?: undefined, init?: Omit<CustomEventInit<D>, 'detail'>]
            : [detail: D, init?: Omit<CustomEventInit<D>, 'detail'>]
          : [detail?: unknown, init?: Omit<CustomEventInit<unknown>, 'detail'>]
      ) => CustomEvent<E[K] extends EventDescriptor<infer D> ? D : unknown>
    : (eventName: string, detail?: unknown) => CustomEvent<unknown>;

/* -------------------------------------------------------------------------- */
/* Async Tasks & Concurrency                                                  */
/* -------------------------------------------------------------------------- */

export type TaskMode = 'latest' | 'drop' | 'enqueue' | 'parallel';
export type TaskStatus = 'idle' | 'pending' | 'resolved' | 'rejected' | 'aborted';

export interface TaskOptions<TData = undefined> {
  mode?: TaskMode;
  debounce?: number;
  initialData?: TData;
  keepPrevious?: boolean;
}

export interface TaskHandle<TData, TArgs extends readonly unknown[] = []> {
  readonly __scionTask: true;
  readonly mode: TaskMode;
  readonly debounce: number;
  readonly status: ReadonlySignal<TaskStatus>;
  readonly data: ReadonlySignal<TData>;
  readonly error: ReadonlySignal<Error | null>;
  readonly runCount: ReadonlySignal<number>;
  readonly abortedCount: ReadonlySignal<number>;
  readonly pending: ReadonlySignal<boolean>;
  readonly idle: ReadonlySignal<boolean>;
  readonly resolved: ReadonlySignal<boolean>;
  readonly rejected: ReadonlySignal<boolean>;
  readonly aborted: ReadonlySignal<boolean>;
  run(...args: TArgs): Promise<TData | undefined>;
  cancel(): void;
  reset(): void;
  dispose(): void;
  [Symbol.dispose](): void;
}

export function createTask<TData, TArgs extends readonly unknown[]>(
  fn: (signal: AbortSignal, ...args: TArgs) => Promise<TData>,
  options: TaskOptions<TData> & { initialData: TData },
  parentAbortSignal?: AbortSignal | null
): TaskHandle<TData, TArgs>;
export function createTask<TData, TArgs extends readonly unknown[]>(
  fn: (signal: AbortSignal, ...args: TArgs) => Promise<TData>,
  options?: TaskOptions<TData | undefined>,
  parentAbortSignal?: AbortSignal | null
): TaskHandle<TData | undefined, TArgs>;

export function sleep(ms: number, abortSignal?: AbortSignal | null): Promise<void>;
export function isAbortError(error: unknown): boolean;

/* -------------------------------------------------------------------------- */
/* Actions, Context & Component Definition                                    */
/* -------------------------------------------------------------------------- */

export interface ActionPayload<TItem = unknown> {
  readonly el: HTMLElement;
  readonly args: Readonly<Record<string, string>>;
  readonly item: TItem;
  readonly key: string | undefined;
  readonly index: number | undefined;
}

export type ActionHandler = (event: Event, payload: ActionPayload) => void | Promise<void>;

export interface SetupContext<
  P extends PropSpecMap,
  R extends RefSpecMap,
  E extends EventsSpec,
> {
  readonly el: HTMLElement;
  readonly props: InferProps<P>;
  readonly refs: InferRefs<R>;
  readonly abortSignal: AbortSignal;
  task<TData, TArgs extends readonly unknown[]>(
    fn: (signal: AbortSignal, ...args: TArgs) => Promise<TData>,
    options: TaskOptions<TData> & { initialData: TData }
  ): TaskHandle<TData, TArgs>;
  task<TData, TArgs extends readonly unknown[]>(
    fn: (signal: AbortSignal, ...args: TArgs) => Promise<TData>,
    options?: TaskOptions<TData | undefined>
  ): TaskHandle<TData | undefined, TArgs>;
  effect(fn: () => void | (() => void)): DisposableCleanup;
  emit: InferEmit<E>;
  on<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    handler: (ev: WindowEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  on<K extends keyof DocumentEventMap>(
    target: Document,
    type: K,
    handler: (ev: DocumentEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  on<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  on(
    target: EventTarget,
    type: string,
    handler: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): void;
  sleep(ms: number, extraSignal?: AbortSignal | null): Promise<void>;
}

export interface SetupResult<
  S extends Record<string, unknown> = Record<string, unknown>,
  A extends Record<string, ActionHandler> = Record<string, ActionHandler>,
> {
  state?: S;
  actions?: A;
  onDisconnect?: () => void;
}

export interface ComponentSchema {
  readonly name: string;
  readonly props: Readonly<
    Record<
      string,
      {
        readonly type: string;
        readonly required: boolean;
        readonly optional: boolean;
        readonly hasDefault: boolean;
        readonly default: unknown;
        readonly values: readonly string[] | null;
        readonly description: string | null;
      }
    >
  >;
  readonly refs: Readonly<
    Record<string, { readonly tag: string | null; readonly optional: boolean }>
  >;
  readonly events: readonly string[];
}

export interface AnyScionComponent {
  readonly name: string;
  readonly props: Readonly<Record<string, PropDescriptor<unknown>>>;
  readonly refs: Readonly<Record<string, { readonly tag: string | null; readonly optional: boolean }>>;
  readonly events: readonly string[];
  readonly setup: (ctx: never) => unknown;
  readonly schema: ComponentSchema;
}

export interface ScionComponent<
  Name extends string = string,
  P extends PropSpecMap = PropSpecMap,
  R extends RefSpecMap = RefSpecMap,
  E extends EventsSpec = EventsSpec,
  S extends Record<string, unknown> = Record<string, unknown>,
  A extends Record<string, ActionHandler> = Record<string, ActionHandler>,
> extends AnyScionComponent {
  readonly name: Name;
  readonly props: P;
  readonly refs: Readonly<Record<string, { readonly tag: string | null; readonly optional: boolean }>>;
  readonly events: readonly string[];
  readonly setup: (ctx: SetupContext<P, R, E>) => SetupResult<S, A> | void;
  readonly schema: ComponentSchema;
}

export function defineComponent<
  const Name extends string,
  const P extends PropSpecMap = Record<never, PropDescriptor<never>>,
  const R extends RefSpecMap = Record<never, RefSpec>,
  const E extends EventsSpec = readonly never[],
  S extends Record<string, unknown> = Record<string, unknown>,
  A extends Record<string, ActionHandler> = Record<string, ActionHandler>,
>(definition: {
  name: Name;
  props?: P;
  refs?: R;
  events?: E;
  setup: (ctx: SetupContext<P, R, E>) => SetupResult<S, A> | void;
}): ScionComponent<Name, P, R, E, S, A>;

export function isComponent(value: unknown): value is AnyScionComponent;

/* -------------------------------------------------------------------------- */
/* Runtime, Diagnostics & AI-Agent Introspection                              */
/* -------------------------------------------------------------------------- */

export type DiagnosticCode =
  | 'SC001'
  | 'SC002'
  | 'SC003'
  | 'SC004'
  | 'SC005'
  | 'SC006'
  | 'SC007'
  | 'SC008'
  | 'SC009'
  | 'SC010';

export const DIAGNOSTIC_CODES: Readonly<Record<DiagnosticCode, string>>;
export const SCION_VERSION: string;

export interface ScionDiagnostic {
  readonly code: DiagnosticCode;
  readonly severity: 'error' | 'warning';
  readonly component: string | null;
  readonly element: string | null;
  readonly attribute: string | null;
  readonly message: string;
  readonly suggestion: string | null;
}

export interface TraceEntry {
  readonly seq: number;
  readonly timestamp: number;
  readonly kind: 'mount' | 'unmount' | 'action' | 'bind' | 'list' | 'task';
  readonly [key: string]: unknown;
}

export interface TaskSnapshot {
  readonly mode: TaskMode;
  readonly debounce: number;
  readonly status: TaskStatus;
  readonly runCount: number;
  readonly abortedCount: number;
  readonly error: string | null;
}

export interface ListSnapshot {
  readonly listPath: string;
  readonly keyField: string;
  readonly keys: readonly string[];
  readonly element: string;
}

export interface InstanceSnapshot {
  readonly id: string;
  readonly component: string;
  readonly parentId: string | null;
  readonly element: string;
  readonly props: Record<string, unknown>;
  readonly state: Record<string, unknown>;
  readonly tasks: Record<string, TaskSnapshot>;
  readonly actions: readonly string[];
  readonly refs: Record<string, string | null>;
  readonly bindingsCount: number;
  readonly lists: readonly ListSnapshot[];
}

export interface InspectionSnapshot {
  readonly version: string;
  readonly root: string;
  readonly contracts: Record<string, ComponentSchema>;
  readonly instances: readonly InstanceSnapshot[];
  readonly diagnostics: readonly ScionDiagnostic[];
  readonly stats: {
    readonly registeredComponents: number;
    readonly mountedInstances: number;
    readonly diagnosticCount: number;
  };
}

export interface MountedInstance<
  S extends Record<string, unknown> = Record<string, unknown>,
  A extends Record<string, ActionHandler> = Record<string, ActionHandler>,
> {
  readonly id: string;
  readonly el: HTMLElement;
  readonly component: AnyScionComponent;
  readonly props: Readonly<Record<string, unknown>>;
  readonly refs: Readonly<Record<string, Element | null>>;
  readonly state: S;
  readonly actions: A;
  bindingsCount(): number;
}

export interface CreateAppOptions {
  components?: readonly AnyScionComponent[] | Record<string, AnyScionComponent>;
  root?: Document | Element | ShadowRoot;
  strict?: boolean;
  onDiagnostic?: (diagnostic: ScionDiagnostic) => void;
  trace?: boolean;
}

export interface ScionApp {
  register(component: AnyScionComponent): ScionApp;
  start(): ScionApp;
  stop(): void;
  mount(el: Element): MountedInstance | null;
  unmount(el: Element): boolean;
  flush(): void;
  getInstance<
    S extends Record<string, unknown> = Record<string, unknown>,
    A extends Record<string, ActionHandler> = Record<string, ActionHandler>,
  >(
    el: Element
  ): MountedInstance<S, A> | null;
  inspect(): InspectionSnapshot;
  getDiagnostics(): ScionDiagnostic[];
  clearDiagnostics(): void;
  setTrace(enabled: boolean): ScionApp;
  getTrace(): TraceEntry[];
  onTrace(listener: (entry: TraceEntry) => void): () => void;
  clearTrace(): void;
  [Symbol.dispose](): void;
}

export function createApp(options?: CreateAppOptions): ScionApp;
