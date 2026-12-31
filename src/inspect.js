/**
 * ScionJS Diagnostics, Causal Tracing, and AI-Agent Introspection
 */

import { isReactive } from './reactivity.js';

export const SCION_VERSION = '0.1.0';

export const DIAGNOSTIC_CODES = Object.freeze({
  SC001: 'Unknown component registered in data-sc',
  SC002: 'Missing required prop or prop validation failure',
  SC003: 'Unknown prop supplied to component',
  SC004: 'Missing required ref, undeclared ref, or ref tag mismatch',
  SC005: 'Unknown state path in data-sc-bind or data-sc-list',
  SC006: 'Unknown action in data-sc-on',
  SC007: 'Forbidden HTML sink or inline style binding',
  SC008: 'Invalid keyed list container or <template> shape',
  SC009: 'Duplicate key encountered during keyed list reconciliation',
  SC010: 'Malformed binding or event syntax',
});

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function closestMatch(needle, candidates) {
  if (!needle || !candidates || candidates.length === 0) return null;
  let best = null;
  let bestDist = Infinity;
  const lower = needle.toLowerCase();
  for (const cand of candidates) {
    const dist = levenshtein(lower, String(cand).toLowerCase());
    if (dist < bestDist) {
      bestDist = dist;
      best = String(cand);
    }
  }
  const threshold = Math.max(2, Math.floor(needle.length * 0.45));
  return bestDist <= threshold ? best : null;
}

export function describeElement(el) {
  if (!el || typeof el !== 'object' || !el.tagName) return '<unknown>';
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : '';
  const sc = el.getAttribute?.('data-sc') ? `[data-sc="${el.getAttribute('data-sc')}"]` : '';
  const ref = el.getAttribute?.('data-sc-ref')
    ? `[data-sc-ref="${el.getAttribute('data-sc-ref')}"]`
    : '';
  return `${tag}${id}${sc}${ref}`;
}

export function createDiagnostic({
  code,
  severity = 'error',
  component = null,
  element = null,
  attribute = null,
  message,
  suggestion = null,
}) {
  return Object.freeze({
    code,
    severity,
    component,
    element: element ? describeElement(element) : null,
    attribute,
    message,
    suggestion,
  });
}

export function serializeValue(value, depth = 0, seen = new WeakSet()) {
  if (depth > 4) return '[max-depth]';
  if (value === null || value === undefined) return value ?? null;
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value;
  if (t === 'bigint') return `${value}n`;
  if (t === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (t === 'symbol') return String(value);

  if (isReactive(value)) {
    return serializeValue(value.peek(), depth, seen);
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof Element !== 'undefined' && value instanceof Element) {
    return describeElement(value);
  }
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const limit = 25;
    const items = value.slice(0, limit).map((item) => serializeValue(item, depth + 1, seen));
    if (value.length > limit) items.push(`...(+${value.length - limit} more)`);
    return items;
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'function' && !isReactive(v)) continue;
    out[k] = serializeValue(v, depth + 1, seen);
  }
  return out;
}

export function createTraceBuffer(maxEntries = 120) {
  const entries = [];
  const listeners = new Set();
  let nextSeq = 0;

  return {
    push(entry) {
      nextSeq += 1;
      const record = Object.freeze({
        seq: nextSeq,
        timestamp: Date.now(),
        ...entry,
      });
      entries.push(record);
      if (entries.length > maxEntries) entries.shift();
      for (const listener of listeners) {
        try {
          listener(record);
        } catch {
          // Trace listeners must never disrupt application execution
        }
      }
      return record;
    },
    list() {
      return entries.slice();
    },
    clear() {
      entries.length = 0;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function buildInspectionSnapshot({ root, registry, instances, diagnostics }) {
  const contracts = {};
  for (const [name, comp] of registry.entries()) {
    contracts[name] = comp.schema;
  }

  const instanceList = [];
  const byElement = new Map();
  for (const inst of instances) {
    byElement.set(inst.el, inst.id);
  }

  for (const inst of instances) {
    let parentId = null;
    let cursor = inst.el.parentElement;
    while (cursor) {
      if (byElement.has(cursor)) {
        parentId = byElement.get(cursor);
        break;
      }
      cursor = cursor.parentElement;
    }

    const stateSnapshot = {};
    const taskSnapshots = {};
    for (const [key, val] of Object.entries(inst.state)) {
      if (val && typeof val === 'object' && val.__scionTask) {
        taskSnapshots[key] = {
          mode: val.mode,
          debounce: val.debounce,
          status: val.status.peek(),
          runCount: val.runCount.peek(),
          abortedCount: val.abortedCount.peek(),
          error: val.error.peek() ? val.error.peek().message : null,
        };
      }
      stateSnapshot[key] = serializeValue(val);
    }

    const refSnapshot = {};
    for (const [refName, refEl] of Object.entries(inst.refs)) {
      refSnapshot[refName] = refEl ? describeElement(refEl) : null;
    }

    const listSnapshots = [];
    for (const listHandle of inst.lists.values()) {
      listSnapshots.push({
        listPath: listHandle.listPath,
        keyField: listHandle.keyField,
        keys: listHandle.getKeys(),
        element: describeElement(listHandle.containerEl),
      });
    }

    instanceList.push({
      id: inst.id,
      component: inst.component.name,
      parentId,
      element: describeElement(inst.el),
      props: serializeValue(inst.props),
      state: stateSnapshot,
      tasks: taskSnapshots,
      actions: Object.keys(inst.actions),
      refs: refSnapshot,
      bindingsCount: inst.bindingsCount(),
      lists: listSnapshots,
    });
  }

  return {
    version: SCION_VERSION,
    root: root === globalThis.document ? '#document' : describeElement(root),
    contracts,
    instances: instanceList,
    diagnostics: diagnostics.slice(),
    stats: {
      registeredComponents: registry.size,
      mountedInstances: instanceList.length,
      diagnosticCount: diagnostics.length,
    },
  };
}
