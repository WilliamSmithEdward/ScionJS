/**
 * ScionJS Fine-Grained DOM Bindings & Declarative Event Wiring
 * Static dotted paths only (no eval, no expression parser, no HTML sinks, no inline styles).
 */

import { closestMatch, createDiagnostic, describeElement } from './inspect.js';
import { effect, isReactive } from './reactivity.js';

const FORBIDDEN_ATTRS = new Set(['style']);
const FORBIDDEN_PROPS = new Set([
  'innerHTML',
  'outerHTML',
  'srcdoc',
  'style',
  'cssText',
  'insertAdjacentHTML',
]);

const KEY_FILTER_MAP = Object.freeze({
  enter: 'Enter',
  escape: 'Escape',
  esc: 'Escape',
  space: ' ',
  tab: 'Tab',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  backspace: 'Backspace',
  delete: 'Delete',
});

const EVENT_MODIFIERS = new Set(['prevent', 'stop', 'self', 'once']);

function isForbiddenAttr(name) {
  const lower = name.toLowerCase();
  return FORBIDDEN_ATTRS.has(lower) || lower.startsWith('on');
}

function isForbiddenProp(name) {
  const lower = name.toLowerCase();
  return FORBIDDEN_PROPS.has(name) || FORBIDDEN_PROPS.has(lower) || lower.startsWith('on');
}

export function splitEntries(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(/[;\n]+/)
    .flatMap((chunk) => chunk.trim().split(/\s+/))
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function parseBindings(raw) {
  const results = [];
  const errors = [];

  for (const entry of splitEntries(raw)) {
    const eqIndex = entry.indexOf('=');
    if (eqIndex <= 0 || eqIndex === entry.length - 1) {
      errors.push({ rawEntry: entry, reason: 'Expected "target=path" format.' });
      continue;
    }

    const lhs = entry.slice(0, eqIndex).trim();
    let rhs = entry.slice(eqIndex + 1).trim();
    let negate = false;
    if (rhs.startsWith('!')) {
      negate = true;
      rhs = rhs.slice(1).trim();
    }

    if (!rhs || !/^[A-Za-z_$][A-Za-z0-9_$-]*(\.[A-Za-z0-9_$-]+)*$/.test(rhs)) {
      errors.push({ rawEntry: entry, reason: `Invalid binding path "${rhs}".` });
      continue;
    }

    if (lhs === 'text' || lhs === 'value' || lhs === 'show') {
      results.push({ target: lhs, name: null, sub: null, path: rhs, negate, rawEntry: entry });
      continue;
    }

    if (lhs.startsWith('attr.')) {
      const name = lhs.slice(5);
      if (!name) {
        errors.push({ rawEntry: entry, reason: 'Missing attribute name after "attr.".' });
      } else {
        results.push({ target: 'attr', name, sub: null, path: rhs, negate, rawEntry: entry });
      }
      continue;
    }

    if (lhs.startsWith('aria.')) {
      const name = lhs.slice(5);
      if (!name) {
        errors.push({ rawEntry: entry, reason: 'Missing ARIA name after "aria.".' });
      } else {
        results.push({ target: 'aria', name, sub: null, path: rhs, negate, rawEntry: entry });
      }
      continue;
    }

    if (lhs.startsWith('class.')) {
      const name = lhs.slice(6);
      if (!name) {
        errors.push({ rawEntry: entry, reason: 'Missing class name after "class.".' });
      } else {
        results.push({ target: 'class', name, sub: null, path: rhs, negate, rawEntry: entry });
      }
      continue;
    }

    if (lhs.startsWith('prop.')) {
      const name = lhs.slice(5);
      if (!name) {
        errors.push({ rawEntry: entry, reason: 'Missing property name after "prop.".' });
      } else {
        results.push({ target: 'prop', name, sub: null, path: rhs, negate, rawEntry: entry });
      }
      continue;
    }

    if (lhs.startsWith('token.')) {
      const rest = lhs.slice(6);
      const dotIndex = rest.indexOf('.');
      if (dotIndex <= 0 || dotIndex === rest.length - 1) {
        errors.push({
          rawEntry: entry,
          reason: 'Expected "token.<attribute>.<tokenName>=path" format.',
        });
      } else {
        const attrName = rest.slice(0, dotIndex);
        const tokenName = rest.slice(dotIndex + 1);
        results.push({
          target: 'token',
          name: attrName,
          sub: tokenName,
          path: rhs,
          negate,
          rawEntry: entry,
        });
      }
      continue;
    }

    errors.push({
      rawEntry: entry,
      reason: `Unknown binding target "${lhs}". Supported: text, value, show, attr.*, aria.*, class.*, token.*.*, prop.*`,
    });
  }

  return { bindings: results, errors };
}

export function parseEvents(raw) {
  const results = [];
  const errors = [];

  for (const entry of splitEntries(raw)) {
    const arrowIndex = entry.indexOf('->');
    if (arrowIndex <= 0 || arrowIndex + 2 >= entry.length) {
      errors.push({ rawEntry: entry, reason: 'Expected "event[.mod]->action" format.' });
      continue;
    }

    const left = entry.slice(0, arrowIndex).trim();
    const actionName = entry.slice(arrowIndex + 2).trim();
    const parts = left.split('.').filter(Boolean);
    const eventName = parts[0];
    const mods = parts.slice(1);

    if (!eventName || !actionName) {
      errors.push({ rawEntry: entry, reason: 'Missing event or action name.' });
      continue;
    }

    const modifiers = new Set();
    const keys = new Set();
    let invalidMod = null;

    for (const mod of mods) {
      const lower = mod.toLowerCase();
      if (EVENT_MODIFIERS.has(lower)) {
        modifiers.add(lower);
      } else if (Object.hasOwn(KEY_FILTER_MAP, lower)) {
        keys.add(KEY_FILTER_MAP[lower]);
      } else {
        invalidMod = mod;
      }
    }

    if (invalidMod) {
      errors.push({ rawEntry: entry, reason: `Unknown event modifier "${invalidMod}".` });
      continue;
    }

    results.push({ eventName, modifiers, keys, actionName, rawEntry: entry });
  }

  return { events: results, errors };
}

export function resolvePath(scope, path) {
  const segments = path.split('.');
  const rootKey = segments[0];
  if (!Object.hasOwn(scope, rootKey)) {
    return { found: false, value: undefined, rootKey };
  }

  let current = scope[rootKey];
  if (isReactive(current)) current = current.value;

  for (let i = 1; i < segments.length; i += 1) {
    if (current === null || current === undefined) {
      return { found: true, value: undefined, rootKey };
    }
    current = current[segments[i]];
    if (isReactive(current)) current = current.value;
  }

  return { found: true, value: current, rootKey };
}

export function applyTokenAttr(el, attrName, token, present) {
  const current = el.getAttribute(attrName) ?? '';
  const tokens = current ? current.split(/\s+/).filter(Boolean) : [];
  const exists = tokens.includes(token);

  if (present && !exists) {
    tokens.push(token);
    el.setAttribute(attrName, tokens.join(' '));
  } else if (!present && exists) {
    const next = tokens.filter((t) => t !== token).join(' ');
    if (next) {
      el.setAttribute(attrName, next);
    } else {
      el.removeAttribute(attrName);
    }
  }
}

function applyBindingValue(el, spec, rawValue) {
  const val = spec.negate ? !rawValue : rawValue;

  switch (spec.target) {
    case 'text': {
      const nextText = val === null || val === undefined ? '' : String(val);
      if (el.textContent !== nextText) {
        el.textContent = nextText;
      }
      break;
    }
    case 'show': {
      const shouldHide = !val;
      if (shouldHide) {
        if (!el.hasAttribute('hidden')) el.setAttribute('hidden', '');
      } else if (el.hasAttribute('hidden')) {
        el.removeAttribute('hidden');
      }
      break;
    }
    case 'value': {
      const tag = el.tagName;
      if (tag === 'INPUT' && el.type === 'checkbox') {
        const checked = Boolean(val);
        if (el.checked !== checked) el.checked = checked;
      } else if (tag === 'INPUT' && el.type === 'radio') {
        const matched = val !== null && val !== undefined && el.value === String(val);
        if (el.checked !== matched) el.checked = matched;
      } else {
        const nextStr = val === null || val === undefined ? '' : String(val);
        if (el.value !== nextStr) el.value = nextStr;
      }
      break;
    }
    case 'attr': {
      if (val === false || val === null || val === undefined) {
        if (el.hasAttribute(spec.name)) el.removeAttribute(spec.name);
      } else if (val === true) {
        if (el.getAttribute(spec.name) !== '') el.setAttribute(spec.name, '');
      } else {
        const next = String(val);
        if (el.getAttribute(spec.name) !== next) el.setAttribute(spec.name, next);
      }
      break;
    }
    case 'aria': {
      const attrName = spec.name.startsWith('aria-') ? spec.name : `aria-${spec.name}`;
      if (val === null || val === undefined) {
        if (el.hasAttribute(attrName)) el.removeAttribute(attrName);
      } else if (typeof val === 'boolean') {
        const next = val ? 'true' : 'false';
        if (el.getAttribute(attrName) !== next) el.setAttribute(attrName, next);
      } else {
        const next = String(val);
        if (el.getAttribute(attrName) !== next) el.setAttribute(attrName, next);
      }
      break;
    }
    case 'class': {
      el.classList.toggle(spec.name, Boolean(val));
      break;
    }
    case 'token': {
      applyTokenAttr(el, spec.name, spec.sub, Boolean(val));
      break;
    }
    case 'prop': {
      if (el[spec.name] !== val) {
        el[spec.name] = val;
      }
      break;
    }
  }
}

function readElementArgs(el) {
  const args = {};
  for (const attr of Array.from(el.attributes)) {
    if (!attr.name.startsWith('data-sc-arg-')) continue;
    const rawKey = attr.name.slice('data-sc-arg-'.length);
    const camelKey = rawKey.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
    args[camelKey] = attr.value;
    if (rawKey !== camelKey) {
      args[rawKey] = attr.value;
    }
  }
  return args;
}

export function bindElement({
  el,
  componentName,
  scope,
  actions,
  itemMeta = null,
  reportDiagnostic,
  onTrace = null,
}) {
  const disposers = [];
  let bindingCount = 0;

  const rawBind = el.getAttribute('data-sc-bind');
  if (rawBind) {
    const { bindings, errors } = parseBindings(rawBind);
    for (const err of errors) {
      reportDiagnostic(
        createDiagnostic({
          code: 'SC010',
          component: componentName,
          element: el,
          attribute: 'data-sc-bind',
          message: `Malformed binding "${err.rawEntry}": ${err.reason}`,
        })
      );
    }

    const scopeKeys = Object.keys(scope);
    for (const spec of bindings) {
      if (
        (spec.target === 'attr' && isForbiddenAttr(spec.name)) ||
        (spec.target === 'token' && isForbiddenAttr(spec.name)) ||
        (spec.target === 'prop' && isForbiddenProp(spec.name))
      ) {
        reportDiagnostic(
          createDiagnostic({
            code: 'SC007',
            component: componentName,
            element: el,
            attribute: 'data-sc-bind',
            message: `Forbidden sink or inline style binding "${spec.rawEntry}". ScionJS disallows innerHTML, event-handler attributes, and inline style manipulation.`,
          })
        );
        continue;
      }

      const rootKey = spec.path.split('.')[0];
      if (!Object.hasOwn(scope, rootKey)) {
        const hint = closestMatch(rootKey, scopeKeys);
        reportDiagnostic(
          createDiagnostic({
            code: 'SC005',
            component: componentName,
            element: el,
            attribute: 'data-sc-bind',
            message: `Unknown state binding "${spec.path}" on component "${componentName}".`,
            suggestion: hint
              ? `Did you mean "${hint}"?`
              : `Available state keys: ${scopeKeys.join(', ') || '(none)'}`,
          })
        );
        continue;
      }

      bindingCount += 1;
      const dispose = effect(() => {
        const resolved = resolvePath(scope, spec.path);
        applyBindingValue(el, spec, resolved.value);
        onTrace?.({
          kind: 'bind',
          component: componentName,
          element: describeElement(el),
          binding: spec.rawEntry,
        });
      });
      disposers.push(dispose);
    }
  }

  const rawOn = el.getAttribute('data-sc-on');
  if (rawOn) {
    const { events, errors } = parseEvents(rawOn);
    for (const err of errors) {
      reportDiagnostic(
        createDiagnostic({
          code: 'SC010',
          component: componentName,
          element: el,
          attribute: 'data-sc-on',
          message: `Malformed event binding "${err.rawEntry}": ${err.reason}`,
        })
      );
    }

    const actionKeys = Object.keys(actions);
    const eventAbort = new AbortController();
    disposers.push(() => eventAbort.abort());

    for (const spec of events) {
      const actionFn = actions[spec.actionName];
      if (typeof actionFn !== 'function') {
        const hint = closestMatch(spec.actionName, actionKeys);
        reportDiagnostic(
          createDiagnostic({
            code: 'SC006',
            component: componentName,
            element: el,
            attribute: 'data-sc-on',
            message: `Unknown action "${spec.actionName}" referenced in data-sc-on on component "${componentName}".`,
            suggestion: hint
              ? `Did you mean "${hint}"?`
              : `Available actions: ${actionKeys.join(', ') || '(none)'}`,
          })
        );
        continue;
      }

      bindingCount += 1;
      const handler = (event) => {
        if (spec.modifiers.has('self') && event.target !== el) return;
        if (spec.keys.size > 0 && !spec.keys.has(event.key)) return;
        if (spec.modifiers.has('prevent')) event.preventDefault();
        if (spec.modifiers.has('stop')) event.stopPropagation();

        const payload = {
          el,
          args: readElementArgs(el),
          item: itemMeta ? itemMeta.item.peek() : undefined,
          key: itemMeta ? itemMeta.key.peek() : undefined,
          index: itemMeta ? itemMeta.index.peek() : undefined,
        };

        onTrace?.({
          kind: 'action',
          component: componentName,
          action: spec.actionName,
          event: spec.eventName,
          element: describeElement(el),
        });

        actionFn(event, payload);
      };

      el.addEventListener(spec.eventName, handler, {
        once: spec.modifiers.has('once'),
        signal: eventAbort.signal,
      });
    }
  }

  return {
    bindingCount,
    dispose() {
      for (const fn of disposers) fn();
      disposers.length = 0;
    },
  };
}
