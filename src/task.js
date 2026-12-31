/**
 * ScionJS Built-In Async & Cancellation Task Engine
 * Concurrency policies: 'latest', 'drop', 'enqueue', 'parallel' with AbortController lifecycle.
 */

import { batch, computed, signal } from './reactivity.js';

export function isAbortError(error) {
  return Boolean(
    error &&
      typeof error === 'object' &&
      (error.name === 'AbortError' || error.code === 'ABORT_ERR')
  );
}

export function createAbortError(message = 'Operation aborted') {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function sleep(ms, abortSignal) {
  return new Promise((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(abortSignal.reason ?? createAbortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timerId);
      reject(abortSignal.reason ?? createAbortError());
    };
    const timerId = setTimeout(() => {
      abortSignal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    abortSignal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function createTask(fn, options = {}, parentAbortSignal = null, onTrace = null) {
  const mode = options.mode ?? 'latest';
  const debounce = options.debounce ?? 0;
  const keepPrevious = options.keepPrevious ?? true;
  const initialData = options.initialData;

  const status = signal('idle');
  const data = signal(initialData);
  const error = signal(null);
  const runCount = signal(0);
  const abortedCount = signal(0);

  const pending = computed(() => status.value === 'pending');
  const idle = computed(() => status.value === 'idle');
  const resolved = computed(() => status.value === 'resolved');
  const rejected = computed(() => status.value === 'rejected');
  const aborted = computed(() => status.value === 'aborted');

  const activeControllers = new Set();
  const queue = [];
  let activeCount = 0;
  let seq = 0;
  let latestSeq = 0;
  let disposed = false;

  const abortAllActive = (reason) => {
    for (const ctrl of Array.from(activeControllers)) {
      if (!ctrl.signal.aborted) {
        abortedCount.value += 1;
        ctrl.abort(reason);
      }
    }
    activeControllers.clear();
  };

  const executeRun = async (args, runSeq, controller) => {
    activeControllers.add(controller);
    activeCount += 1;

    batch(() => {
      status.value = 'pending';
      error.value = null;
      runCount.value += 1;
      if (!keepPrevious) {
        data.value = initialData;
      }
    });

    onTrace?.({ kind: 'task', phase: 'start', mode, runSeq });

    try {
      if (debounce > 0) {
        await sleep(debounce, controller.signal);
      }
      if (controller.signal.aborted) {
        throw controller.signal.reason ?? createAbortError();
      }

      const result = await fn(controller.signal, ...args);
      if (controller.signal.aborted || disposed) {
        return undefined;
      }
      if (mode === 'latest' && runSeq !== latestSeq) {
        return undefined;
      }

      batch(() => {
        data.value = result;
        error.value = null;
        if (mode !== 'parallel' || activeCount <= 1) {
          status.value = 'resolved';
        }
      });

      onTrace?.({ kind: 'task', phase: 'resolve', mode, runSeq });
      return result;
    } catch (err) {
      if (disposed) return undefined;
      if (controller.signal.aborted || isAbortError(err)) {
        if (runSeq === latestSeq && activeCount <= 1 && status.peek() === 'pending') {
          status.value = 'aborted';
        }
        onTrace?.({ kind: 'task', phase: 'abort', mode, runSeq });
        return undefined;
      }
      if (mode === 'latest' && runSeq !== latestSeq) {
        return undefined;
      }

      const normalizedError = err instanceof Error ? err : new Error(String(err));
      batch(() => {
        error.value = normalizedError;
        status.value = 'rejected';
      });
      onTrace?.({ kind: 'task', phase: 'reject', mode, runSeq, error: normalizedError.message });
      return undefined;
    } finally {
      activeControllers.delete(controller);
      activeCount = Math.max(0, activeCount - 1);
      if (mode === 'enqueue' && queue.length > 0 && !disposed) {
        const nextJob = queue.shift();
        nextJob.start();
      }
    }
  };

  const run = (...args) => {
    if (disposed || parentAbortSignal?.aborted) {
      return Promise.resolve(undefined);
    }

    if (mode === 'drop' && activeCount > 0) {
      onTrace?.({ kind: 'task', phase: 'drop', mode });
      return Promise.resolve(undefined);
    }

    if (mode === 'latest') {
      abortAllActive(createAbortError('Superseded by newer task run'));
    }

    seq += 1;
    const runSeq = seq;
    latestSeq = runSeq;
    const controller = new AbortController();

    if (mode === 'enqueue' && activeCount > 0) {
      return new Promise((resolve) => {
        queue.push({
          controller,
          resolve,
          start: () => {
            if (controller.signal.aborted || disposed) {
              resolve(undefined);
              return;
            }
            executeRun(args, runSeq, controller).then(resolve);
          },
        });
      });
    }

    return executeRun(args, runSeq, controller);
  };

  const cancel = () => {
    while (queue.length > 0) {
      const queued = queue.shift();
      abortedCount.value += 1;
      queued.controller.abort(createAbortError('Task queue cancelled'));
      queued.resolve(undefined);
    }
    const hadActive = activeControllers.size > 0;
    abortAllActive(createAbortError('Task cancelled'));
    if (hadActive && !disposed) {
      status.value = 'aborted';
    }
  };

  const reset = () => {
    cancel();
    batch(() => {
      status.value = 'idle';
      data.value = initialData;
      error.value = null;
    });
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancel();
  };

  if (parentAbortSignal) {
    if (parentAbortSignal.aborted) {
      dispose();
    } else {
      parentAbortSignal.addEventListener('abort', dispose, { once: true });
    }
  }

  const handle = {
    __scionTask: true,
    mode,
    debounce,
    status,
    data,
    error,
    runCount,
    abortedCount,
    pending,
    idle,
    resolved,
    rejected,
    aborted,
    run,
    cancel,
    reset,
    dispose,
  };

  if (typeof Symbol !== 'undefined' && Symbol.dispose) {
    handle[Symbol.dispose] = dispose;
  }

  return handle;
}
