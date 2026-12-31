/**
 * ScionJS Typed Component Contracts
 * Explicit prop schemas, ref declarations, CustomEvent declarations, and runtime validation.
 */

import { closestMatch, createDiagnostic } from './inspect.js';

const PROP_BRAND = Symbol('scion.prop');
const EVENT_BRAND = Symbol('scion.event');
const COMPONENT_BRAND = Symbol('scion.component');

function makeProp(type, parse, options = {}) {
  return Object.freeze({
    [PROP_BRAND]: true,
    type,
    optional: Boolean(options.optional),
    hasDefault: Object.hasOwn(options, 'default'),
    defaultValue: options.default,
    values: options.values ? Object.freeze([...options.values]) : null,
    validate: options.validate ?? null,
    description: options.description ?? null,
    parse,
  });
}

export const prop = Object.freeze({
  string(options = {}) {
    return makeProp(
      'string',
      (raw) => {
        if (typeof raw === 'string') return { ok: true, value: raw };
        if (typeof raw === 'number' || typeof raw === 'boolean') {
          return { ok: true, value: String(raw) };
        }
        return { ok: false, reason: `expected string, received ${typeof raw}` };
      },
      options
    );
  },

  number(options = {}) {
    return makeProp(
      'number',
      (raw) => {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          return { ok: true, value: raw };
        }
        if (typeof raw === 'string' && raw.trim() !== '') {
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) return { ok: true, value: parsed };
        }
        return { ok: false, reason: `expected finite number, received ${JSON.stringify(raw)}` };
      },
      options
    );
  },

  boolean(options = {}) {
    return makeProp(
      'boolean',
      (raw) => {
        if (typeof raw === 'boolean') return { ok: true, value: raw };
        if (typeof raw === 'string') {
          const norm = raw.trim().toLowerCase();
          if (norm === '' || norm === 'true' || norm === '1') return { ok: true, value: true };
          if (norm === 'false' || norm === '0') return { ok: true, value: false };
        }
        return {
          ok: false,
          reason: `expected boolean ("true"/"false"), received ${JSON.stringify(raw)}`,
        };
      },
      options
    );
  },

  enum(values, options = {}) {
    const allowed = [...values];
    return makeProp(
      'enum',
      (raw) => {
        const str = typeof raw === 'string' ? raw : String(raw);
        if (allowed.includes(str)) return { ok: true, value: str };
        return {
          ok: false,
          reason: `expected one of [${allowed.join(', ')}], received ${JSON.stringify(raw)}`,
        };
      },
      { ...options, values: allowed }
    );
  },

  json(options = {}) {
    return makeProp(
      'json',
      (raw) => {
        if (typeof raw === 'string') {
          try {
            return { ok: true, value: JSON.parse(raw) };
          } catch (err) {
            return { ok: false, reason: `invalid JSON (${err.message})` };
          }
        }
        if (raw !== undefined) return { ok: true, value: raw };
        return { ok: false, reason: 'missing JSON value' };
      },
      options
    );
  },

  array(options = {}) {
    return makeProp(
      'array',
      (raw) => {
        if (Array.isArray(raw)) return { ok: true, value: raw };
        if (typeof raw === 'string') {
          const trimmed = raw.trim();
          if (trimmed.startsWith('[')) {
            try {
              const parsed = JSON.parse(trimmed);
              if (Array.isArray(parsed)) return { ok: true, value: parsed };
            } catch (err) {
              return { ok: false, reason: `invalid JSON array (${err.message})` };
            }
          }
          if (trimmed === '') return { ok: true, value: [] };
          return {
            ok: true,
            value: trimmed.split(',').map((part) => part.trim()),
          };
        }
        return { ok: false, reason: `expected array, received ${typeof raw}` };
      },
      options
    );
  },
});

export function event(description = null) {
  return Object.freeze({
    [EVENT_BRAND]: true,
    description,
  });
}

function kebabToCamel(str) {
  return str.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function normalizeEvents(events) {
  if (!events) return Object.freeze([]);
  if (Array.isArray(events)) return Object.freeze([...events]);
  return Object.freeze(Object.keys(events));
}

function normalizeRefs(refs) {
  const out = {};
  if (!refs) return Object.freeze(out);
  for (const [name, spec] of Object.entries(refs)) {
    if (typeof spec === 'string') {
      out[name] = Object.freeze({ tag: spec.toLowerCase(), optional: false });
    } else {
      out[name] = Object.freeze({
        tag: spec?.tag ? String(spec.tag).toLowerCase() : null,
        optional: Boolean(spec?.optional),
      });
    }
  }
  return Object.freeze(out);
}

export function defineComponent(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new TypeError('[ScionJS] defineComponent() requires a component definition object.');
  }
  const { name, props = {}, refs = {}, events = [], setup } = definition;
  if (typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(name)) {
    throw new TypeError(
      `[ScionJS] Component name "${String(name)}" must be lowercase kebab-case (e.g. "search-box").`
    );
  }
  if (typeof setup !== 'function') {
    throw new TypeError(`[ScionJS] Component "${name}" must provide a setup(ctx) function.`);
  }

  const normalizedRefs = normalizeRefs(refs);
  const normalizedEvents = normalizeEvents(events);
  const propSchemas = {};

  for (const [propName, descriptor] of Object.entries(props)) {
    if (!descriptor || !descriptor[PROP_BRAND]) {
      throw new TypeError(
        `[ScionJS] Component "${name}" prop "${propName}" must use prop.string/number/boolean/enum/json/array().`
      );
    }
    propSchemas[propName] = {
      type: descriptor.type,
      required: !descriptor.optional && !descriptor.hasDefault,
      optional: descriptor.optional,
      hasDefault: descriptor.hasDefault,
      default: descriptor.hasDefault ? descriptor.defaultValue : undefined,
      values: descriptor.values,
      description: descriptor.description,
    };
  }

  const schema = Object.freeze({
    name,
    props: Object.freeze(propSchemas),
    refs: normalizedRefs,
    events: normalizedEvents,
  });

  return Object.freeze({
    [COMPONENT_BRAND]: true,
    name,
    props: Object.freeze({ ...props }),
    refs: normalizedRefs,
    events: normalizedEvents,
    setup,
    schema,
  });
}

export function isComponent(value) {
  return Boolean(value && typeof value === 'object' && value[COMPONENT_BRAND]);
}

function findInlinePropsScript(rootEl) {
  for (const child of rootEl.children) {
    if (
      child.tagName === 'SCRIPT' &&
      child.getAttribute('type') === 'application/json' &&
      child.hasAttribute('data-sc-props')
    ) {
      return child;
    }
  }
  return null;
}

export function parseElementProps(rootEl, component, reportDiagnostic) {
  const rawProps = Object.create(null);

  const scriptEl = findInlinePropsScript(rootEl);
  if (scriptEl) {
    try {
      const parsed = JSON.parse(scriptEl.textContent || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          rawProps[k] = v;
        }
      } else {
        reportDiagnostic(
          createDiagnostic({
            code: 'SC002',
            component: component.name,
            element: scriptEl,
            attribute: 'data-sc-props',
            message: 'Inline <script data-sc-props> must contain a JSON object.',
          })
        );
      }
    } catch (err) {
      reportDiagnostic(
        createDiagnostic({
          code: 'SC002',
          component: component.name,
          element: scriptEl,
          attribute: 'data-sc-props',
          message: `Invalid JSON in <script data-sc-props>: ${err.message}`,
        })
      );
    }
  }

  const declaredKeys = Object.keys(component.props);
  for (const attr of Array.from(rootEl.attributes)) {
    if (!attr.name.startsWith('data-sc-prop-')) continue;
    const rawKey = attr.name.slice('data-sc-prop-'.length);
    const camelKey = kebabToCamel(rawKey);
    const resolvedKey = Object.hasOwn(component.props, rawKey) ? rawKey : camelKey;
    rawProps[resolvedKey] = attr.value;
  }

  for (const suppliedKey of Object.keys(rawProps)) {
    if (!Object.hasOwn(component.props, suppliedKey)) {
      const hint = closestMatch(suppliedKey, declaredKeys);
      reportDiagnostic(
        createDiagnostic({
          code: 'SC003',
          severity: 'warning',
          component: component.name,
          element: rootEl,
          attribute: `data-sc-prop-${suppliedKey}`,
          message: `Unknown prop "${suppliedKey}" supplied to component "${component.name}".`,
          suggestion: hint ? `Did you mean "${hint}"?` : null,
        })
      );
    }
  }

  const resolved = {};
  for (const [propName, descriptor] of Object.entries(component.props)) {
    if (Object.hasOwn(rawProps, propName)) {
      const result = descriptor.parse(rawProps[propName]);
      if (!result.ok) {
        reportDiagnostic(
          createDiagnostic({
            code: 'SC002',
            component: component.name,
            element: rootEl,
            attribute: `data-sc-prop-${propName}`,
            message: `Invalid prop "${propName}" on "${component.name}": ${result.reason}.`,
          })
        );
        resolved[propName] = descriptor.hasDefault ? descriptor.defaultValue : undefined;
        continue;
      }
      if (descriptor.validate) {
        const verdict = descriptor.validate(result.value);
        if (verdict !== true) {
          reportDiagnostic(
            createDiagnostic({
              code: 'SC002',
              component: component.name,
              element: rootEl,
              attribute: `data-sc-prop-${propName}`,
              message:
                typeof verdict === 'string'
                  ? `Prop "${propName}" validation failed: ${verdict}`
                  : `Prop "${propName}" failed custom validator on "${component.name}".`,
            })
          );
        }
      }
      resolved[propName] = result.value;
    } else if (descriptor.hasDefault) {
      resolved[propName] =
        typeof descriptor.defaultValue === 'function'
          ? descriptor.defaultValue()
          : descriptor.defaultValue;
    } else if (descriptor.optional) {
      resolved[propName] = undefined;
    } else {
      reportDiagnostic(
        createDiagnostic({
          code: 'SC002',
          component: component.name,
          element: rootEl,
          attribute: `data-sc-prop-${propName}`,
          message: `Missing required prop "${propName}" (${descriptor.type}) on component "${component.name}".`,
        })
      );
      resolved[propName] = undefined;
    }
  }

  return Object.freeze(resolved);
}

export function resolveComponentRefs(rootEl, component, walkScope, reportDiagnostic, targetRefs) {
  const refs = targetRefs ?? {};
  const found = new Map();
  const declaredNames = Object.keys(component.refs);

  walkScope(rootEl, (el) => {
    const refName = el.getAttribute('data-sc-ref');
    if (!refName) return;
    if (!Object.hasOwn(component.refs, refName)) {
      const hint = closestMatch(refName, declaredNames);
      reportDiagnostic(
        createDiagnostic({
          code: 'SC004',
          severity: 'warning',
          component: component.name,
          element: el,
          attribute: 'data-sc-ref',
          message: `Undeclared ref "${refName}" inside component "${component.name}".`,
          suggestion: hint ? `Did you mean "${hint}"?` : null,
        })
      );
      return;
    }
    found.set(refName, el);
  });

  for (const [refName, spec] of Object.entries(component.refs)) {
    const el = found.get(refName) ?? null;
    if (!el && !spec.optional) {
      reportDiagnostic(
        createDiagnostic({
          code: 'SC004',
          component: component.name,
          element: rootEl,
          attribute: 'data-sc-ref',
          message: `Missing required ref "${refName}" in component "${component.name}".`,
          suggestion: `Add data-sc-ref="${refName}" inside this component.`,
        })
      );
    } else if (el && spec.tag && el.tagName.toLowerCase() !== spec.tag) {
      reportDiagnostic(
        createDiagnostic({
          code: 'SC004',
          component: component.name,
          element: el,
          attribute: 'data-sc-ref',
          message: `Ref "${refName}" expected <${spec.tag}>, found <${el.tagName.toLowerCase()}>.`,
        })
      );
    }
    refs[refName] = el;
  }

  return refs;
}
