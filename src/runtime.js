/**
 * ScionJS Application Runtime & Native MutationObserver Fragment Lifecycle
 * Donut-scoped component mounting, automatic inner/outer fragment swaps, and clean disposal.
 */

import { bindElement } from './bindings.js';
import { isComponent, parseElementProps, resolveComponentRefs } from './contract.js';
import {
  buildInspectionSnapshot,
  closestMatch,
  createDiagnostic,
  createTraceBuffer,
  describeElement,
} from './inspect.js';
import { MANAGED_LIST_CONTAINERS, mountList } from './list.js';
import { effect, flush, untracked } from './reactivity.js';
import { createTask, sleep } from './task.js';

let instanceCounter = 0;

function isElementNode(node) {
  return Boolean(node && node.nodeType === 1);
}

function walkDonutScope(rootEl, visit, includeRoot = false) {
  if (includeRoot) visit(rootEl);
  const stack = [];
  for (let i = rootEl.children.length - 1; i >= 0; i -= 1) {
    stack.push(rootEl.children[i]);
  }
  while (stack.length > 0) {
    const current = stack.pop();
    if (current.hasAttribute('data-sc')) continue;
    visit(current);
    if (current.tagName === 'TEMPLATE') continue;
    if (current.hasAttribute('data-sc-list')) continue;
    for (let i = current.children.length - 1; i >= 0; i -= 1) {
      stack.push(current.children[i]);
    }
  }
}

function findEnclosingManagedList(el, stopAt) {
  let cur = el.parentElement;
  while (cur && cur !== stopAt) {
    if (MANAGED_LIST_CONTAINERS.has(cur)) return cur;
    cur = cur.parentElement;
  }
  return null;
}

function composeAbortSignal(primary, secondary) {
  if (!secondary) return primary;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([primary, secondary]);
  }
  const merged = new AbortController();
  const forward = (src) => {
    if (!merged.signal.aborted) merged.abort(src.reason);
  };
  if (primary.aborted) forward(primary);
  else primary.addEventListener('abort', () => forward(primary), { once: true });
  if (secondary.aborted) forward(secondary);
  else secondary.addEventListener('abort', () => forward(secondary), { once: true });
  return merged.signal;
}

export function createApp(options = {}) {
  const {
    components = [],
    root = typeof document !== 'undefined' ? document : null,
    strict = true,
    onDiagnostic = null,
    trace = false,
  } = options;

  if (!root) {
    throw new Error('[ScionJS] createApp() requires a DOM root (document, Element, or ShadowRoot).');
  }

  const registry = new Map();
  const instancesByEl = new WeakMap();
  const instances = new Set();
  const diagnostics = [];
  const traceBuffer = createTraceBuffer();
  let traceEnabled = Boolean(trace);
  let observer = null;
  let started = false;

  const pushTrace = (entry) => {
    if (!traceEnabled) return;
    traceBuffer.push(entry);
  };

  const reportDiagnostic = (diag) => {
    diagnostics.push(diag);
    if (typeof onDiagnostic === 'function') {
      onDiagnostic(diag);
    } else if (strict && typeof console !== 'undefined') {
      const fn = diag.severity === 'warning' ? console.warn : console.error;
      const hint = diag.suggestion ? ` ${diag.suggestion}` : '';
      fn(`[ScionJS ${diag.code}] ${diag.message}${hint}`);
    }
  };

  const registerComponent = (comp) => {
    if (!isComponent(comp)) {
      throw new TypeError('[ScionJS] Every item in components must be created via defineComponent().');
    }
    registry.set(comp.name, comp);
  };

  if (Array.isArray(components)) {
    for (const comp of components) registerComponent(comp);
  } else if (components && typeof components === 'object') {
    for (const comp of Object.values(components)) registerComponent(comp);
  }

  const bindNodeIntoInstance = (inst, node) => {
    if (inst.nodeDisposers.has(node)) return;
    const localDisposers = [];
    let count = 0;

    if (node.hasAttribute('data-sc-list') && !inst.lists.has(node)) {
      const listHandle = mountList({
        containerEl: node,
        componentName: inst.component.name,
        scope: inst.state,
        actions: inst.actions,
        reportDiagnostic,
        onTrace: pushTrace,
      });
      if (listHandle) {
        inst.lists.set(node, listHandle);
        localDisposers.push(() => {
          listHandle.dispose();
          inst.lists.delete(node);
        });
      }
    }

    if (node.hasAttribute('data-sc-bind') || node.hasAttribute('data-sc-on')) {
      const bound = bindElement({
        el: node,
        componentName: inst.component.name,
        scope: inst.state,
        actions: inst.actions,
        reportDiagnostic,
        onTrace: pushTrace,
      });
      count += bound.bindingCount;
      localDisposers.push(bound.dispose);
    }

    if (localDisposers.length > 0) {
      inst.nodeDisposers.set(node, {
        count,
        dispose() {
          for (const fn of localDisposers) fn();
          localDisposers.length = 0;
        },
      });
    }
  };

  const unbindSubtreeFromInstance = (inst, subtreeRoot) => {
    const stack = [subtreeRoot];
    while (stack.length > 0) {
      const current = stack.pop();
      const rec = inst.nodeDisposers.get(current);
      if (rec) {
        rec.dispose();
        inst.nodeDisposers.delete(current);
      }
      if (current.children) {
        for (let i = current.children.length - 1; i >= 0; i -= 1) {
          stack.push(current.children[i]);
        }
      }
    }
  };

  const mountElement = (el) => {
    if (!isElementNode(el)) return null;
    if (instancesByEl.has(el)) return instancesByEl.get(el);

    const compName = (el.getAttribute('data-sc') ?? '').trim();
    if (!compName) return null;

    const component = registry.get(compName);
    if (!component) {
      const hint = closestMatch(compName, Array.from(registry.keys()));
      reportDiagnostic(
        createDiagnostic({
          code: 'SC001',
          component: compName,
          element: el,
          attribute: 'data-sc',
          message: `Unknown component "${compName}" on ${describeElement(el)}.`,
          suggestion: hint ? `Did you mean "${hint}"?` : null,
        })
      );
      return null;
    }

    const abortController = new AbortController();
    const effectDisposers = [];
    const props = parseElementProps(el, component, reportDiagnostic);
    const refs = resolveComponentRefs(el, component, walkDonutScope, reportDiagnostic);

    const ctx = Object.freeze({
      el,
      props,
      refs,
      abortSignal: abortController.signal,
      task(fn, taskOptions = {}) {
        return createTask(fn, taskOptions, abortController.signal, pushTrace);
      },
      effect(fn) {
        const dispose = effect(fn);
        effectDisposers.push(dispose);
        return dispose;
      },
      emit(eventName, detail, eventInit = {}) {
        if (component.events.length > 0 && !component.events.includes(eventName)) {
          const hint = closestMatch(eventName, component.events);
          reportDiagnostic(
            createDiagnostic({
              code: 'SC006',
              severity: 'warning',
              component: component.name,
              element: el,
              message: `Component "${component.name}" emitted undeclared event "${eventName}".`,
              suggestion: hint ? `Did you mean "${hint}"?` : null,
            })
          );
        }
        const customEvent = new CustomEvent(eventName, {
          detail,
          bubbles: true,
          composed: true,
          cancelable: true,
          ...eventInit,
        });
        el.dispatchEvent(customEvent);
        return customEvent;
      },
      on(target, type, handler, listenerOptions = {}) {
        const opts =
          typeof listenerOptions === 'boolean' ? { capture: listenerOptions } : listenerOptions;
        const signal = composeAbortSignal(abortController.signal, opts.signal);
        target.addEventListener(type, handler, { ...opts, signal });
      },
      sleep(ms, extraSignal = null) {
        return sleep(ms, composeAbortSignal(abortController.signal, extraSignal));
      },
    });

    const setupResult = untracked(() => component.setup(ctx)) ?? {};
    const state = setupResult.state ?? {};
    const actions = setupResult.actions ?? {};
    const onDisconnect =
      typeof setupResult.onDisconnect === 'function' ? setupResult.onDisconnect : null;

    instanceCounter += 1;
    const id = el.getAttribute('data-sc-id') || el.id || `${compName}#${instanceCounter}`;

    const inst = {
      id,
      el,
      component,
      props,
      refs,
      state,
      actions,
      abortController,
      effectDisposers,
      onDisconnect,
      nodeDisposers: new Map(),
      lists: new Map(),
      bindingsCount() {
        let total = 0;
        for (const rec of inst.nodeDisposers.values()) total += rec.count;
        for (const listHandle of inst.lists.values()) total += listHandle.getBindingCount();
        return total;
      },
    };

    instancesByEl.set(el, inst);
    instances.add(inst);

    walkDonutScope(
      el,
      (node) => {
        bindNodeIntoInstance(inst, node);
      },
      true
    );

    // Mount any nested [data-sc] islands synchronously inserted during setup().
    if (typeof el.querySelectorAll === 'function') {
      for (const child of el.querySelectorAll('[data-sc]')) {
        if (!instancesByEl.has(child)) {
          mountElement(child);
        }
      }
    }

    pushTrace({
      kind: 'mount',
      id: inst.id,
      component: component.name,
      element: describeElement(el),
    });

    return inst;
  };

  const unmountElement = (el) => {
    const inst = instancesByEl.get(el);
    if (!inst) return false;

    for (const rec of inst.nodeDisposers.values()) rec.dispose();
    inst.nodeDisposers.clear();

    for (const listHandle of inst.lists.values()) listHandle.dispose();
    inst.lists.clear();

    for (const disposeEff of inst.effectDisposers) disposeEff();
    inst.effectDisposers.length = 0;

    inst.abortController.abort();
    if (inst.onDisconnect) {
      try {
        inst.onDisconnect();
      } catch (err) {
        reportDiagnostic(
          createDiagnostic({
            code: 'SC001',
            component: inst.component.name,
            element: el,
            message: `Error in onDisconnect() for "${inst.component.name}": ${err.message}`,
          })
        );
      }
    }

    instancesByEl.delete(el);
    instances.delete(inst);

    pushTrace({
      kind: 'unmount',
      id: inst.id,
      component: inst.component.name,
      element: describeElement(el),
    });

    return true;
  };

  const mountSubtree = (container) => {
    if (isElementNode(container) && container.hasAttribute('data-sc')) {
      mountElement(container);
    }
    if (typeof container.querySelectorAll === 'function') {
      for (const el of container.querySelectorAll('[data-sc]')) {
        mountElement(el);
      }
    }
  };

  const unmountSubtree = (container) => {
    if (typeof container.querySelectorAll === 'function') {
      const descendants = Array.from(container.querySelectorAll('[data-sc]')).reverse();
      for (const el of descendants) {
        unmountElement(el);
      }
    }
    if (isElementNode(container) && instancesByEl.has(container)) {
      unmountElement(container);
    }
  };

  const findOwningInstance = (node) => {
    let cur = node?.parentElement ?? null;
    while (cur) {
      const inst = instancesByEl.get(cur);
      if (inst) return inst;
      if (cur.hasAttribute('data-sc')) return null;
      cur = cur.parentElement;
    }
    return null;
  };

  const handleMutations = (records) => {
    const affectedOwners = new Set();

    for (const record of records) {
      if (record.type === 'attributes' && record.attributeName === 'data-sc') {
        const target = record.target;
        if (!isElementNode(target)) continue;
        const prevInst = instancesByEl.get(target);
        const nextName = (target.getAttribute('data-sc') ?? '').trim();
        if (prevInst && prevInst.component.name !== nextName) {
          unmountElement(target);
        }
        if (nextName && !instancesByEl.has(target)) {
          mountElement(target);
        }
        continue;
      }

      if (record.type !== 'childList') continue;

      const ownerOfTarget =
        isElementNode(record.target) && instancesByEl.has(record.target)
          ? instancesByEl.get(record.target)
          : findOwningInstance(record.target);

      for (const removed of record.removedNodes) {
        if (!isElementNode(removed)) continue;
        // Nodes reordered via insertBefore() within the same root stay connected and must keep state.
        if (removed.isConnected && observeTarget.contains(removed)) continue;
        unmountSubtree(removed);
        if (ownerOfTarget && !findEnclosingManagedList(record.target, ownerOfTarget.el)) {
          unbindSubtreeFromInstance(ownerOfTarget, removed);
          affectedOwners.add(ownerOfTarget);
        }
      }

      for (const added of record.addedNodes) {
        if (!isElementNode(added)) continue;
        mountSubtree(added);
        if (
          ownerOfTarget &&
          !added.hasAttribute('data-sc') &&
          !MANAGED_LIST_CONTAINERS.has(record.target) &&
          !findEnclosingManagedList(added, ownerOfTarget.el)
        ) {
          walkDonutScope(
            added,
            (node) => {
              bindNodeIntoInstance(ownerOfTarget, node);
            },
            true
          );
          affectedOwners.add(ownerOfTarget);
        }
      }
    }

    for (const owner of affectedOwners) {
      if (!instances.has(owner)) continue;
      resolveComponentRefs(owner.el, owner.component, walkDonutScope, reportDiagnostic, owner.refs);
    }
  };

  const observeTarget =
    root.nodeType === 9 ? root.documentElement ?? root : root;

  const app = {
    register(comp) {
      registerComponent(comp);
      if (started) mountSubtree(root);
      return app;
    },
    start() {
      if (started) return app;
      started = true;
      mountSubtree(root);
      if (typeof MutationObserver !== 'undefined' && observeTarget) {
        observer = new MutationObserver(handleMutations);
        observer.observe(observeTarget, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-sc'],
        });
      }
      return app;
    },
    stop() {
      if (!started) return;
      started = false;
      observer?.disconnect();
      observer = null;
      for (const inst of Array.from(instances).reverse()) {
        unmountElement(inst.el);
      }
    },
    mount: mountElement,
    unmount: unmountElement,
    flush,
    getInstance(el) {
      return instancesByEl.get(el) ?? null;
    },
    inspect() {
      return buildInspectionSnapshot({ root, registry, instances, diagnostics });
    },
    getDiagnostics() {
      return diagnostics.slice();
    },
    clearDiagnostics() {
      diagnostics.length = 0;
    },
    setTrace(enabled) {
      traceEnabled = Boolean(enabled);
      return app;
    },
    getTrace() {
      return traceBuffer.list();
    },
    onTrace(listener) {
      traceEnabled = true;
      return traceBuffer.subscribe(listener);
    },
    clearTrace() {
      traceBuffer.clear();
    },
  };

  if (typeof Symbol !== 'undefined' && Symbol.dispose) {
    app[Symbol.dispose] = () => app.stop();
  }

  return app;
}
