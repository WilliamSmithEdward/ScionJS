/**
 * ScionJS Keyed <template> List Reconciliation
 * Clones HTML-owned <template> blueprints, adopts SSR [data-sc-item-key] nodes in place,
 * preserves DOM node identity via Longest Increasing Subsequence (LIS) minimal moves,
 * and isolates per-item updates with dedicated item signals.
 */

import { bindElement, resolvePath } from './bindings.js';
import { closestMatch, createDiagnostic } from './inspect.js';
import { effect, signal, untracked } from './reactivity.js';

export const MANAGED_LIST_CONTAINERS = new WeakSet();

function computeLisIndices(sequence) {
  const n = sequence.length;
  const tails = [];
  const tailIndices = [];
  const prev = new Array(n).fill(-1);

  for (let i = 0; i < n; i += 1) {
    const val = sequence[i];
    if (val < 0) continue;

    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] < val) lo = mid + 1;
      else hi = mid;
    }

    tails[lo] = val;
    tailIndices[lo] = i;
    if (lo > 0) prev[i] = tailIndices[lo - 1];
  }

  const stay = new Set();
  let k = tailIndices.length > 0 ? tailIndices[tailIndices.length - 1] : -1;
  while (k !== -1) {
    stay.add(k);
    k = prev[k];
  }
  return stay;
}

function findDirectTemplate(containerEl) {
  for (const child of containerEl.children) {
    if (child.tagName === 'TEMPLATE') return child;
  }
  return null;
}

function walkItemSubtree(rootEl, visit) {
  visit(rootEl);
  const stack = [];
  for (let i = rootEl.children.length - 1; i >= 0; i -= 1) {
    stack.push(rootEl.children[i]);
  }
  while (stack.length > 0) {
    const current = stack.pop();
    if (current.tagName === 'TEMPLATE') continue;
    if (current.hasAttribute('data-sc')) continue;
    visit(current);
    if (current.hasAttribute('data-sc-list')) continue;
    for (let i = current.children.length - 1; i >= 0; i -= 1) {
      stack.push(current.children[i]);
    }
  }
}

function extractItemKey(item, keyField) {
  if (keyField === '$self') return String(item);
  if (item === null || item === undefined || typeof item !== 'object') {
    return String(item);
  }
  const segments = keyField.split('.');
  let cur = item;
  for (const seg of segments) {
    if (cur === null || cur === undefined) return '';
    cur = cur[seg];
  }
  return cur === null || cur === undefined ? '' : String(cur);
}

export function mountList({
  containerEl,
  componentName,
  scope,
  actions,
  reportDiagnostic,
  onTrace = null,
}) {
  const listPath = (containerEl.getAttribute('data-sc-list') ?? '').trim();
  const keyField = (containerEl.getAttribute('data-sc-key') ?? '').trim();

  if (!listPath) {
    reportDiagnostic(
      createDiagnostic({
        code: 'SC008',
        component: componentName,
        element: containerEl,
        attribute: 'data-sc-list',
        message: 'data-sc-list attribute cannot be empty.',
      })
    );
    return null;
  }

  if (!keyField) {
    reportDiagnostic(
      createDiagnostic({
        code: 'SC008',
        component: componentName,
        element: containerEl,
        attribute: 'data-sc-key',
        message: `Keyed list "${listPath}" requires a data-sc-key attribute (e.g. data-sc-key="id").`,
      })
    );
    return null;
  }

  const rootKey = listPath.split('.')[0];
  const scopeKeys = Object.keys(scope);
  if (!Object.hasOwn(scope, rootKey)) {
    const hint = closestMatch(rootKey, scopeKeys);
    reportDiagnostic(
      createDiagnostic({
        code: 'SC005',
        component: componentName,
        element: containerEl,
        attribute: 'data-sc-list',
        message: `Unknown list state path "${listPath}" on component "${componentName}".`,
        suggestion: hint ? `Did you mean "${hint}"?` : null,
      })
    );
    return null;
  }

  const templateEl = findDirectTemplate(containerEl);
  if (!templateEl) {
    reportDiagnostic(
      createDiagnostic({
        code: 'SC008',
        component: componentName,
        element: containerEl,
        attribute: 'data-sc-list',
        message: `Keyed list "${listPath}" requires a direct <template> child element.`,
      })
    );
    return null;
  }

  if (templateEl.content.children.length !== 1) {
    reportDiagnostic(
      createDiagnostic({
        code: 'SC008',
        component: componentName,
        element: templateEl,
        attribute: 'data-sc-list',
        message: `Keyed list <template> for "${listPath}" must contain exactly 1 root element (found ${templateEl.content.children.length}).`,
      })
    );
    return null;
  }

  MANAGED_LIST_CONTAINERS.add(containerEl);

  const records = new Map();
  let orderedKeys = [];

  // Adopt pre-rendered SSR children carrying data-sc-item-key before first reconciliation.
  const ssrNodes = new Map();
  for (const child of Array.from(containerEl.children)) {
    if (child === templateEl) continue;
    const existingKey = child.getAttribute('data-sc-item-key');
    if (existingKey !== null) {
      ssrNodes.set(existingKey, child);
    }
  }

  const bindItemRecord = (el, key, initialItem, initialIndex) => {
    const itemSig = signal(initialItem);
    const indexSig = signal(initialIndex);
    const keySig = signal(key);

    const itemScope = Object.assign(Object.create(null), scope, {
      item: itemSig,
      $index: indexSig,
      $key: keySig,
    });
    const itemMeta = { item: itemSig, key: keySig, index: indexSig };
    const disposers = [];
    let bindingCount = 0;

    walkItemSubtree(el, (node) => {
      if (node.hasAttribute('data-sc-list') && node !== containerEl) {
        const nestedList = mountList({
          containerEl: node,
          componentName,
          scope: itemScope,
          actions,
          reportDiagnostic,
          onTrace,
        });
        if (nestedList) {
          disposers.push(() => nestedList.dispose());
          bindingCount += 1;
        }
      }
      if (node.hasAttribute('data-sc-bind') || node.hasAttribute('data-sc-on')) {
        const bound = bindElement({
          el: node,
          componentName,
          scope: itemScope,
          actions,
          itemMeta,
          reportDiagnostic,
          onTrace,
        });
        disposers.push(bound.dispose);
        bindingCount += bound.bindingCount;
      }
    });

    return {
      key,
      el,
      itemSig,
      indexSig,
      keySig,
      bindingCount,
      dispose() {
        for (const fn of disposers) fn();
        disposers.length = 0;
      },
    };
  };

  const reconcile = (items) => {
    const doc = containerEl.ownerDocument;
    const prevActive = doc?.activeElement ?? null;
    const focusInsideList = Boolean(prevActive && containerEl.contains(prevActive));

    const nextEntries = [];
    const seenKeys = new Set();

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const key = extractItemKey(item, keyField);
      if (seenKeys.has(key)) {
        reportDiagnostic(
          createDiagnostic({
            code: 'SC009',
            component: componentName,
            element: containerEl,
            attribute: 'data-sc-key',
            message: `Duplicate key "${key}" in keyed list "${listPath}".`,
          })
        );
        continue;
      }
      seenKeys.add(key);
      nextEntries.push({ key, item, index: nextEntries.length });
    }

    // 1. Dispose and remove keys that left the list.
    for (const [oldKey, rec] of Array.from(records.entries())) {
      if (!seenKeys.has(oldKey)) {
        rec.dispose();
        rec.el.remove();
        records.delete(oldKey);
      }
    }

    // Discard any unadopted SSR nodes once reconciled.
    for (const [ssrKey, ssrEl] of Array.from(ssrNodes.entries())) {
      if (!seenKeys.has(ssrKey)) {
        ssrEl.remove();
        ssrNodes.delete(ssrKey);
      }
    }

    // 2. Map old DOM order for existing records to compute minimal moves via LIS.
    const oldIndexByKey = new Map();
    let oldPos = 0;
    for (const child of containerEl.children) {
      if (child === templateEl) continue;
      const k = child.getAttribute('data-sc-item-key');
      if (k !== null && seenKeys.has(k)) {
        oldIndexByKey.set(k, oldPos);
        oldPos += 1;
      }
    }

    const nextRecords = [];
    const sourcePositions = [];

    for (const entry of nextEntries) {
      let rec = records.get(entry.key);
      if (rec) {
        rec.itemSig.value = entry.item;
        rec.indexSig.value = entry.index;
        sourcePositions.push(oldIndexByKey.get(entry.key) ?? -1);
      } else if (ssrNodes.has(entry.key)) {
        const adoptedEl = ssrNodes.get(entry.key);
        ssrNodes.delete(entry.key);
        rec = untracked(() => bindItemRecord(adoptedEl, entry.key, entry.item, entry.index));
        records.set(entry.key, rec);
        sourcePositions.push(oldIndexByKey.get(entry.key) ?? -1);
      } else {
        const cloned = templateEl.content.firstElementChild.cloneNode(true);
        cloned.setAttribute('data-sc-item-key', entry.key);
        rec = untracked(() => bindItemRecord(cloned, entry.key, entry.item, entry.index));
        records.set(entry.key, rec);
        sourcePositions.push(-1);
      }
      nextRecords.push(rec);
    }

    // 3. Move only non-LIS / newly created items right-to-left before the anchor.
    const stayIndices = computeLisIndices(sourcePositions);
    let anchor = templateEl;
    for (let i = nextRecords.length - 1; i >= 0; i -= 1) {
      const rec = nextRecords[i];
      if (!stayIndices.has(i) || rec.el.parentNode !== containerEl) {
        containerEl.insertBefore(rec.el, anchor);
      }
      anchor = rec.el;
    }

    if (
      focusInsideList &&
      prevActive &&
      containerEl.contains(prevActive) &&
      doc.activeElement !== prevActive &&
      typeof prevActive.focus === 'function'
    ) {
      prevActive.focus({ preventScroll: true });
    }

    orderedKeys = nextRecords.map((r) => r.key);
    onTrace?.({
      kind: 'list',
      component: componentName,
      listPath,
      count: orderedKeys.length,
    });
  };

  const disposeEffect = effect(() => {
    const resolved = resolvePath(scope, listPath);
    const items = Array.isArray(resolved.value) ? resolved.value : [];
    reconcile(items);
  });

  return {
    containerEl,
    listPath,
    keyField,
    getKeys() {
      return orderedKeys.slice();
    },
    getBindingCount() {
      let total = 1;
      for (const rec of records.values()) total += rec.bindingCount;
      return total;
    },
    dispose() {
      disposeEffect();
      for (const rec of records.values()) {
        rec.dispose();
      }
      records.clear();
      orderedKeys = [];
      MANAGED_LIST_CONTAINERS.delete(containerEl);
    },
  };
}
