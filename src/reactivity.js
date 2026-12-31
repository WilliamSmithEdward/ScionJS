/**
 * ScionJS Reactivity Engine
 * Push-pull, glitch-free fine-grained signals, computed values, effects, and batching.
 */

const SIGNAL_BRAND = Symbol('scion.signal');
const COMPUTED_BRAND = Symbol('scion.computed');
const MAX_FLUSH_PASSES = 100;

let activeObserver = null;
let batchDepth = 0;
let flushScheduled = false;
let flushing = false;
const pendingEffects = new Set();

export function isSignal(value) {
  return Boolean(value && typeof value === 'object' && value[SIGNAL_BRAND]);
}

export function isComputed(value) {
  return Boolean(value && typeof value === 'object' && value[COMPUTED_BRAND]);
}

export function isReactive(value) {
  return isSignal(value) || isComputed(value);
}

function trackDependency(node) {
  if (!activeObserver) return;
  activeObserver.deps.set(node, node.version);
  node.subs.add(activeObserver);
}

function cleanupDependencies(observer) {
  for (const dep of observer.deps.keys()) {
    dep.subs.delete(observer);
  }
  observer.deps.clear();
}

function scheduleFlush() {
  if (batchDepth > 0 || flushScheduled || flushing) return;
  flushScheduled = true;
  queueMicrotask(() => {
    flushScheduled = false;
    flush();
  });
}

function propagateDirty(node) {
  for (const sub of node.subs) {
    if (sub.kind === 'computed') {
      if (!sub.dirty) {
        sub.dirty = true;
        propagateDirty(sub);
      }
    } else if (sub.kind === 'effect' && !sub.disposed) {
      pendingEffects.add(sub);
    }
  }
}

function depsChanged(observer) {
  if (observer.deps.size === 0) return true;
  for (const [dep, seenVersion] of observer.deps.entries()) {
    if (dep.kind === 'computed') {
      dep.refresh();
    }
    if (dep.version !== seenVersion) {
      return true;
    }
  }
  return false;
}

function runEffect(node) {
  if (node.disposed) return;
  if (node.initialized && !depsChanged(node)) return;

  if (typeof node.cleanup === 'function') {
    const prevCleanup = node.cleanup;
    node.cleanup = undefined;
    prevCleanup();
  }

  cleanupDependencies(node);
  const prevObserver = activeObserver;
  activeObserver = node;
  try {
    node.initialized = true;
    const maybeCleanup = node.fn();
    if (typeof maybeCleanup === 'function') {
      node.cleanup = maybeCleanup;
    }
  } finally {
    activeObserver = prevObserver;
  }
}

export function flush() {
  if (flushing) return;
  flushing = true;
  try {
    let passes = 0;
    while (pendingEffects.size > 0) {
      passes += 1;
      if (passes > MAX_FLUSH_PASSES) {
        pendingEffects.clear();
        throw new Error(
          '[ScionJS] Exceeded maximum reactive flush passes (100). Check for an effect mutating its own dependency.'
        );
      }
      const queue = Array.from(pendingEffects);
      pendingEffects.clear();
      for (const eff of queue) {
        runEffect(eff);
      }
    }
  } finally {
    flushing = false;
  }
}

export function batch(fn) {
  batchDepth += 1;
  try {
    return fn();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0 && pendingEffects.size > 0) {
      scheduleFlush();
    }
  }
}

export function untracked(fn) {
  const prev = activeObserver;
  activeObserver = null;
  try {
    return fn();
  } finally {
    activeObserver = prev;
  }
}

export function signal(initialValue, options = {}) {
  const equals = options.equals ?? Object.is;
  const node = {
    kind: 'signal',
    value: initialValue,
    version: 0,
    subs: new Set(),
  };

  const api = {
    [SIGNAL_BRAND]: true,
    get value() {
      trackDependency(node);
      return node.value;
    },
    set value(nextValue) {
      if (equals(node.value, nextValue)) return;
      node.value = nextValue;
      node.version += 1;
      propagateDirty(node);
      if (pendingEffects.size > 0) {
        scheduleFlush();
      }
    },
    peek() {
      return node.value;
    },
    update(updater) {
      api.value = updater(node.value);
      return node.value;
    },
  };

  return api;
}

export function computed(fn, options = {}) {
  const equals = options.equals ?? Object.is;
  const node = {
    kind: 'computed',
    fn,
    value: undefined,
    version: 0,
    dirty: true,
    computing: false,
    initialized: false,
    deps: new Map(),
    subs: new Set(),
    refresh() {
      if (!node.dirty) return;
      if (node.computing) {
        throw new Error('[ScionJS] Circular computed dependency detected.');
      }
      if (node.initialized && !depsChanged(node)) {
        node.dirty = false;
        return;
      }
      node.computing = true;
      cleanupDependencies(node);
      const prevObserver = activeObserver;
      activeObserver = node;
      try {
        const nextValue = node.fn();
        if (!node.initialized || !equals(node.value, nextValue)) {
          node.value = nextValue;
          node.version += 1;
        }
        node.initialized = true;
        node.dirty = false;
      } finally {
        activeObserver = prevObserver;
        node.computing = false;
      }
    },
  };

  return {
    [COMPUTED_BRAND]: true,
    get value() {
      node.refresh();
      trackDependency(node);
      return node.value;
    },
    peek() {
      node.refresh();
      return node.value;
    },
  };
}

export function effect(fn) {
  const node = {
    kind: 'effect',
    fn,
    deps: new Map(),
    cleanup: undefined,
    initialized: false,
    disposed: false,
  };

  runEffect(node);

  const dispose = () => {
    if (node.disposed) return;
    node.disposed = true;
    pendingEffects.delete(node);
    cleanupDependencies(node);
    if (typeof node.cleanup === 'function') {
      const prevCleanup = node.cleanup;
      node.cleanup = undefined;
      prevCleanup();
    }
  };

  if (typeof Symbol !== 'undefined' && Symbol.dispose) {
    dispose[Symbol.dispose] = dispose;
  }

  return dispose;
}
