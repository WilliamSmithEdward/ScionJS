/**
 * ScionJS Public Entrypoint (Zero-Build Native ESM)
 * HTML owns the structure. CSS owns the presentation. JS owns state-to-DOM sync.
 */

export {
  signal,
  computed,
  effect,
  batch,
  flush,
  untracked,
  isSignal,
  isComputed,
  isReactive,
} from './reactivity.js';

export { prop, event, defineComponent, isComponent } from './contract.js';

export { createTask, sleep, isAbortError } from './task.js';

export { createApp } from './runtime.js';

export { DIAGNOSTIC_CODES, SCION_VERSION } from './inspect.js';
