#!/usr/bin/env node
/**
 * ScionJS Zero-Dependency CLI & Static Contract Verifier
 * Commands:
 *   scion check   [--root <dir>] [--strict] [--json]
 *   scion inspect [--root <dir>] [--json]
 *   scion context [--root <dir>] [--compact]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parseBindings, parseEvents } from '../src/bindings.js';
import { closestMatch, SCION_VERSION } from '../src/inspect.js';

const IGNORE_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'vendor',
  'var',
  'coverage',
  '.vite',
]);

const CODE_EXTS = new Set(['.js', '.mjs', '.ts']);
const MARKUP_EXTS = new Set(['.html', '.htm', '.twig', '.erb', '.njk', '.hbs', '.php']);
const FORBIDDEN_ATTRS = new Set(['style']);
const FORBIDDEN_PROPS = new Set([
  'innerHTML',
  'outerHTML',
  'srcdoc',
  'style',
  'cssText',
  'insertAdjacentHTML',
]);
const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function walkFiles(rootDir) {
  const codeFiles = [];
  const markupFiles = [];

  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (entry.name.endsWith('.d.ts')) continue;
        if (CODE_EXTS.has(ext)) codeFiles.push(fullPath);
        if (MARKUP_EXTS.has(ext) || entry.name.endsWith('.blade.php')) {
          markupFiles.push(fullPath);
        }
      }
    }
  };

  visit(rootDir);
  return { codeFiles, markupFiles };
}

function findMatchingBrace(source, openIndex, openChar = '{', closeChar = '}') {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') i += 1;
      else if (ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelProperties(block) {
  const entries = [];
  let start = 0;
  let brace = 0;
  let bracket = 0;
  let paren = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < block.length; i += 1) {
    const ch = block[i];
    const next = block[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') i += 1;
      else if (ch === '`') inTemplate = false;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inTemplate = true;
    else if (ch === '{') brace += 1;
    else if (ch === '}') brace -= 1;
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket -= 1;
    else if (ch === '(') paren += 1;
    else if (ch === ')') paren -= 1;
    else if (ch === ',' && brace === 0 && bracket === 0 && paren === 0) {
      const part = block.slice(start, i).trim();
      if (part) entries.push(part);
      start = i + 1;
    }
  }
  const tail = block.slice(start).trim();
  if (tail) entries.push(tail);
  return entries;
}

function stripLeadingComments(text) {
  let out = text.trim();
  while (out.startsWith('//') || out.startsWith('/*')) {
    if (out.startsWith('//')) {
      const nl = out.indexOf('\n');
      out = nl === -1 ? '' : out.slice(nl + 1).trim();
    } else {
      const end = out.indexOf('*/');
      out = end === -1 ? '' : out.slice(end + 2).trim();
    }
  }
  return out;
}

function extractObjectKeys(block) {
  const keys = [];
  for (const rawEntry of splitTopLevelProperties(block)) {
    const entry = stripLeadingComments(rawEntry);
    if (!entry || entry.startsWith('...')) continue;
    const methodMatch = entry.match(/^(?:async\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
    if (methodMatch) {
      keys.push({ key: methodMatch[1], value: entry });
      continue;
    }
    const kvMatch = entry.match(/^(['"]?)([A-Za-z_$][A-Za-z0-9_$-]*)\1\s*:/);
    if (kvMatch) {
      keys.push({ key: kvMatch[2], value: entry.slice(kvMatch[0].length).trim() });
      continue;
    }
    const shorthandMatch = entry.match(/^([A-Za-z_$][A-Za-z0-9_$]*)$/);
    if (shorthandMatch) {
      keys.push({ key: shorthandMatch[1], value: shorthandMatch[1] });
    }
  }
  return keys;
}

function extractNamedObjectBlock(source, propName) {
  const regex = new RegExp(`(?:^|[,{\\s])${propName}\\s*:\\s*\\{`, 'g');
  const match = regex.exec(source);
  if (!match) return null;
  const openIdx = match.index + match[0].length - 1;
  const closeIdx = findMatchingBrace(source, openIdx, '{', '}');
  if (closeIdx === -1) return null;
  return source.slice(openIdx + 1, closeIdx);
}

export function extractContractsFromSource(source, filePath) {
  const contracts = [];
  const sinkViolations = [];
  const callRegex = /defineComponent\s*\(\s*\{/g;
  let match;

  while ((match = callRegex.exec(source)) !== null) {
    const openBrace = match.index + match[0].length - 1;
    const closeBrace = findMatchingBrace(source, openBrace, '{', '}');
    if (closeBrace === -1) continue;
    const body = source.slice(openBrace + 1, closeBrace);

    const nameMatch = body.match(/(?:^|[,{\s])name\s*:\s*['"]([a-z][a-z0-9-]*)['"]/);
    if (!nameMatch) continue;
    const name = nameMatch[1];

    const propsBlock = extractNamedObjectBlock(body, 'props');
    const props = {};
    if (propsBlock) {
      for (const { key, value } of extractObjectKeys(propsBlock)) {
        const typeMatch = value.match(/prop\.(string|number|boolean|enum|json|array)\s*\(/);
        const optional = /\boptional\s*:\s*true\b/.test(value);
        const hasDefault = /\bdefault\s*:/.test(value);
        props[key] = {
          type: typeMatch ? typeMatch[1] : 'unknown',
          required: !optional && !hasDefault,
          optional,
          hasDefault,
        };
      }
    }

    const refsBlock = extractNamedObjectBlock(body, 'refs');
    const refs = {};
    if (refsBlock) {
      for (const { key, value } of extractObjectKeys(refsBlock)) {
        const strTag = value.match(/^['"]([a-zA-Z0-9-]+)['"]$/);
        const objTag = value.match(/\btag\s*:\s*['"]([a-zA-Z0-9-]+)['"]/);
        const optional = /\boptional\s*:\s*true\b/.test(value);
        refs[key] = {
          tag: (strTag?.[1] ?? objTag?.[1] ?? null)?.toLowerCase() ?? null,
          optional,
        };
      }
    }

    const events = [];
    const eventsArrMatch = body.match(/(?:^|[,{\s])events\s*:\s*\[([^\]]*)\]/);
    if (eventsArrMatch) {
      for (const ev of eventsArrMatch[1].matchAll(/['"]([^'"]+)['"]/g)) {
        events.push(ev[1]);
      }
    } else {
      const eventsObjBlock = extractNamedObjectBlock(body, 'events');
      if (eventsObjBlock) {
        for (const { key } of extractObjectKeys(eventsObjBlock)) events.push(key);
      }
    }

    // Extract return { state: { ... }, actions: { ... } } inside setup
    const setupIdx = body.search(/\bsetup\s*\(/);
    const state = [];
    const actions = [];
    if (setupIdx !== -1) {
      const setupOpen = body.indexOf('{', setupIdx);
      const setupClose = setupOpen !== -1 ? findMatchingBrace(body, setupOpen, '{', '}') : -1;
      if (setupClose !== -1) {
        const setupBody = body.slice(setupOpen + 1, setupClose);
        const returnMatches = [...setupBody.matchAll(/\breturn\s*\{/g)];
        const lastReturn = returnMatches.at(-1);
        if (lastReturn) {
          const retOpen = lastReturn.index + lastReturn[0].length - 1;
          const retClose = findMatchingBrace(setupBody, retOpen, '{', '}');
          if (retClose !== -1) {
            const retBody = setupBody.slice(retOpen + 1, retClose);
            const stateBlock = extractNamedObjectBlock(retBody, 'state');
            if (stateBlock) {
              for (const { key } of extractObjectKeys(stateBlock)) state.push(key);
            }
            const actionsBlock = extractNamedObjectBlock(retBody, 'actions');
            if (actionsBlock) {
              for (const { key } of extractObjectKeys(actionsBlock)) actions.push(key);
            }
          }
        }
      }
    }

    contracts.push({
      name,
      file: filePath,
      props,
      refs,
      events,
      state,
      actions,
    });
  }

  if (contracts.length > 0) {
    const lines = source.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*\/\//.test(line)) continue;
      if (/\.\s*(innerHTML|outerHTML|insertAdjacentHTML)\b/.test(line)) {
        sinkViolations.push({
          code: 'SC007',
          severity: 'error',
          file: filePath,
          line: i + 1,
          message: 'Forbidden HTML sink detected in ScionJS component module.',
        });
      }
      if (/\.\s*style\s*(\.|\[|=)/.test(line)) {
        sinkViolations.push({
          code: 'SC007',
          severity: 'error',
          file: filePath,
          line: i + 1,
          message: 'Forbidden inline style manipulation detected in ScionJS component module.',
        });
      }
    }
  }

  return { contracts, sinkViolations };
}

function parseTagAttributes(attrStr) {
  const attrs = new Map();
  const attrRegex = /([a-zA-Z0-9_:@.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = attrRegex.exec(attrStr)) !== null) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    attrs.set(name, value);
  }
  return attrs;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function kebabToCamel(str) {
  return str.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

export function auditMarkupSource(html, filePath, contractsByName) {
  const diagnostics = [];
  const usages = [];
  const hasContracts = contractsByName.size > 0;

  // Strip HTML & Twig comments while preserving newlines for accurate line numbers.
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\{#[\s\S]*?#\}/g, (m) => m.replace(/[^\n]/g, ' '));

  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*)?)(\/?)>/g;
  const tagStack = [];
  const componentStack = [];
  const listStack = [];
  let templateDepth = 0;
  let ignoreDepth = 0;
  let match;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    const full = match[0];
    const isClose = full.startsWith('</');
    const tag = match[1].toLowerCase();
    const attrStr = match[2] || '';
    const selfClosing = match[3] === '/' || VOID_TAGS.has(tag);
    const line = lineNumberAt(cleaned, match.index);

    if (isClose) {
      while (tagStack.length > 0) {
        const popped = tagStack.pop();
        if (popped.ignored) ignoreDepth = Math.max(0, ignoreDepth - 1);
        if (popped.tag === 'template') templateDepth = Math.max(0, templateDepth - 1);
        if (popped.listEntry) {
          const listInfo = listStack.pop();
          if (listInfo && !listInfo.hasTemplate) {
            diagnostics.push({
              code: 'SC008',
              severity: 'error',
              file: filePath,
              line: listInfo.line,
              component: listInfo.component,
              message: `Keyed list "${listInfo.listPath}" is missing a direct <template> child element.`,
            });
          }
        }
        if (popped.compEntry) {
          const compFrame = componentStack.pop();
          if (compFrame?.contract) {
            for (const [propName, pSpec] of Object.entries(compFrame.contract.props)) {
              if (
                pSpec.required &&
                !compFrame.hasJsonProps &&
                !compFrame.suppliedProps.has(propName)
              ) {
                diagnostics.push({
                  code: 'SC002',
                  severity: 'error',
                  file: filePath,
                  line: compFrame.line,
                  component: compFrame.name,
                  message: `Missing required prop "${propName}" (${pSpec.type}) on component "${compFrame.name}".`,
                });
              }
            }
            for (const [refName, rSpec] of Object.entries(compFrame.contract.refs)) {
              if (!rSpec.optional && !compFrame.foundRefs.has(refName)) {
                diagnostics.push({
                  code: 'SC004',
                  severity: 'error',
                  file: filePath,
                  line: compFrame.line,
                  component: compFrame.name,
                  message: `Missing required ref "${refName}" inside component "${compFrame.name}".`,
                });
              }
            }
          }
        }
        if (popped.tag === tag) break;
      }
      continue;
    }

    const attrs = parseTagAttributes(attrStr);
    const startsIgnore = attrs.has('data-sc-ignore');
    if (ignoreDepth > 0) {
      if (!selfClosing) {
        if (tag === 'template') templateDepth += 1;
        tagStack.push({ tag, compEntry: null, listEntry: null, ignored: startsIgnore });
        if (startsIgnore) ignoreDepth += 1;
      }
      continue;
    }

    let compEntry = null;
    let listEntry = null;

    if (tag === 'template') {
      const parentList = listStack.at(-1);
      if (parentList && tagStack.at(-1)?.listEntry === parentList) {
        parentList.hasTemplate = true;
      }
    }

    const currentComp = componentStack.at(-1) ?? null;

    if (tag === 'script' && attrs.has('data-sc-props') && currentComp) {
      currentComp.hasJsonProps = true;
    }

    if (attrs.has('data-sc')) {
      const compName = attrs.get('data-sc').trim();
      const contract = contractsByName.get(compName) ?? null;
      usages.push({ component: compName, file: filePath, line });

      if (hasContracts && !contract && !compName.includes('{{')) {
        const hint = closestMatch(compName, Array.from(contractsByName.keys()));
        diagnostics.push({
          code: 'SC001',
          severity: 'error',
          file: filePath,
          line,
          component: compName,
          message: `Unknown component "${compName}" in data-sc.`,
          suggestion: hint ? `Did you mean "${hint}"?` : null,
        });
      }

      const suppliedProps = new Set();
      for (const attrName of attrs.keys()) {
        if (!attrName.startsWith('data-sc-prop-')) continue;
        const rawKey = attrName.slice('data-sc-prop-'.length);
        const camelKey = kebabToCamel(rawKey);
        const propKey = contract && Object.hasOwn(contract.props, rawKey) ? rawKey : camelKey;
        suppliedProps.add(propKey);

        if (contract && !Object.hasOwn(contract.props, propKey)) {
          const hint = closestMatch(propKey, Object.keys(contract.props));
          diagnostics.push({
            code: 'SC003',
            severity: 'warning',
            file: filePath,
            line,
            component: compName,
            message: `Unknown prop "${propKey}" supplied to "${compName}".`,
            suggestion: hint ? `Did you mean "${hint}"?` : null,
          });
        }
      }

      compEntry = {
        name: compName,
        contract,
        line,
        suppliedProps,
        foundRefs: new Set(),
        hasJsonProps: false,
        templateDepth,
      };
      componentStack.push(compEntry);
    }

    const activeComp = componentStack.at(-1) ?? null;

    if (attrs.has('data-sc-ref') && activeComp && templateDepth === activeComp.templateDepth) {
      const refName = attrs.get('data-sc-ref').trim();
      activeComp.foundRefs.add(refName);
      if (activeComp.contract) {
        const refSpec = activeComp.contract.refs[refName];
        if (!refSpec) {
          const hint = closestMatch(refName, Object.keys(activeComp.contract.refs));
          diagnostics.push({
            code: 'SC004',
            severity: 'warning',
            file: filePath,
            line,
            component: activeComp.name,
            message: `Undeclared ref "${refName}" inside component "${activeComp.name}".`,
            suggestion: hint ? `Did you mean "${hint}"?` : null,
          });
        } else if (refSpec.tag && refSpec.tag !== tag) {
          diagnostics.push({
            code: 'SC004',
            severity: 'error',
            file: filePath,
            line,
            component: activeComp.name,
            message: `Ref "${refName}" expected <${refSpec.tag}>, found <${tag}>.`,
          });
        }
      }
    }

    if (attrs.has('data-sc-list')) {
      const listPath = attrs.get('data-sc-list').trim();
      const keyField = (attrs.get('data-sc-key') ?? '').trim();
      if (!keyField) {
        diagnostics.push({
          code: 'SC008',
          severity: 'error',
          file: filePath,
          line,
          component: activeComp?.name ?? null,
          message: `Keyed list "${listPath}" requires a data-sc-key attribute.`,
        });
      }
      if (activeComp?.contract && activeComp.contract.state.length > 0 && listPath) {
        const rootKey = listPath.split('.')[0];
        const allowed = new Set(activeComp.contract.state);
        if (templateDepth > 0) {
          allowed.add('item');
          allowed.add('$index');
          allowed.add('$key');
        }
        if (!allowed.has(rootKey)) {
          const hint = closestMatch(rootKey, Array.from(allowed));
          diagnostics.push({
            code: 'SC005',
            severity: 'error',
            file: filePath,
            line,
            component: activeComp.name,
            message: `Unknown list state path "${listPath}" on "${activeComp.name}".`,
            suggestion: hint ? `Did you mean "${hint}"?` : null,
          });
        }
      }
      listEntry = {
        listPath,
        line,
        component: activeComp?.name ?? null,
        hasTemplate: false,
      };
      listStack.push(listEntry);
    }

    if (attrs.has('data-sc-bind')) {
      const rawBind = attrs.get('data-sc-bind');
      if (!rawBind.includes('{{')) {
        const { bindings, errors } = parseBindings(rawBind);
        for (const err of errors) {
          diagnostics.push({
            code: 'SC010',
            severity: 'error',
            file: filePath,
            line,
            component: activeComp?.name ?? null,
            message: `Malformed binding "${err.rawEntry}": ${err.reason}`,
          });
        }
        for (const spec of bindings) {
          const lowerName = (spec.name ?? '').toLowerCase();
          if (
            ((spec.target === 'attr' || spec.target === 'token') &&
              (FORBIDDEN_ATTRS.has(lowerName) || lowerName.startsWith('on'))) ||
            (spec.target === 'prop' &&
              (FORBIDDEN_PROPS.has(spec.name) ||
                FORBIDDEN_PROPS.has(lowerName) ||
                lowerName.startsWith('on')))
          ) {
            diagnostics.push({
              code: 'SC007',
              severity: 'error',
              file: filePath,
              line,
              component: activeComp?.name ?? null,
              message: `Forbidden HTML sink or inline style binding "${spec.rawEntry}".`,
            });
            continue;
          }
          if (activeComp?.contract && activeComp.contract.state.length > 0) {
            const rootKey = spec.path.split('.')[0];
            const allowed = new Set(activeComp.contract.state);
            if (templateDepth > 0 || listStack.length > 0) {
              allowed.add('item');
              allowed.add('$index');
              allowed.add('$key');
            }
            if (!allowed.has(rootKey)) {
              const hint = closestMatch(rootKey, Array.from(allowed));
              diagnostics.push({
                code: 'SC005',
                severity: 'error',
                file: filePath,
                line,
                component: activeComp.name,
                message: `Unknown state binding "${spec.path}" on "${activeComp.name}".`,
                suggestion: hint ? `Did you mean "${hint}"?` : null,
              });
            }
          }
        }
      }
    }

    if (attrs.has('data-sc-on')) {
      const rawOn = attrs.get('data-sc-on');
      if (!rawOn.includes('{{')) {
        const { events, errors } = parseEvents(rawOn);
        for (const err of errors) {
          diagnostics.push({
            code: 'SC010',
            severity: 'error',
            file: filePath,
            line,
            component: activeComp?.name ?? null,
            message: `Malformed event binding "${err.rawEntry}": ${err.reason}`,
          });
        }
        for (const spec of events) {
          if (activeComp?.contract && activeComp.contract.actions.length > 0) {
            if (!activeComp.contract.actions.includes(spec.actionName)) {
              const hint = closestMatch(spec.actionName, activeComp.contract.actions);
              diagnostics.push({
                code: 'SC006',
                severity: 'error',
                file: filePath,
                line,
                component: activeComp.name,
                message: `Unknown action "${spec.actionName}" on "${activeComp.name}".`,
                suggestion: hint ? `Did you mean "${hint}"?` : null,
              });
            }
          }
        }
      }
    }

    if (!selfClosing) {
      if (tag === 'template') templateDepth += 1;
      if (startsIgnore) ignoreDepth += 1;
      tagStack.push({ tag, compEntry, listEntry, ignored: startsIgnore });
    } else {
      if (listEntry) listStack.pop();
      if (compEntry) componentStack.pop();
    }
  }

  return { diagnostics, usages };
}

export function analyzeProject(rootDir) {
  const absRoot = path.resolve(rootDir);
  const { codeFiles, markupFiles } = walkFiles(absRoot);
  const contractsByName = new Map();
  const diagnostics = [];

  for (const file of codeFiles) {
    const source = fs.readFileSync(file, 'utf8');
    const rel = path.relative(absRoot, file).replace(/\\/g, '/');
    const { contracts, sinkViolations } = extractContractsFromSource(source, rel);
    for (const c of contracts) {
      contractsByName.set(c.name, c);
    }
    diagnostics.push(...sinkViolations);
  }

  const allUsages = [];
  for (const file of markupFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const rel = path.relative(absRoot, file).replace(/\\/g, '/');
    const { diagnostics: markupDiags, usages } = auditMarkupSource(html, rel, contractsByName);
    diagnostics.push(...markupDiags);
    allUsages.push(...usages);
  }

  return {
    version: SCION_VERSION,
    root: absRoot,
    filesScanned: codeFiles.length + markupFiles.length,
    contracts: Array.from(contractsByName.values()),
    usages: allUsages,
    diagnostics,
  };
}

function parseCliArgs(argv) {
  const command = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'help';
  let root = process.cwd();
  let json = false;
  let strict = false;
  let compact = false;

  for (let i = command === 'help' ? 0 : 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--strict') strict = true;
    else if (arg === '--compact') compact = true;
    else if (arg === '--root' && argv[i + 1]) {
      root = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--root=')) {
      root = arg.slice('--root='.length);
    }
  }

  return { command, root, json, strict, compact };
}

function formatCompactContext(report) {
  const lines = [
    `# ScionJS v${report.version} Project Context`,
    'HTML surface: data-sc="<name>" | data-sc-prop-<k> | data-sc-bind="<target>=<path>" | data-sc-on="<ev>[.mod]-><act>" | data-sc-ref="<ref>" | data-sc-list="<path>" data-sc-key="<key>"',
    'Targets: text, value, show, attr.<name>, aria.<name>, class.<name>, token.<attr>.<tok>, prop.<name> (no style/innerHTML/on*)',
    `Components (${report.contracts.length}):`,
  ];

  for (const c of report.contracts) {
    const propList = Object.entries(c.props)
      .map(([k, v]) => `${k}${v.required ? '!' : '?'}:${v.type}`)
      .join(', ');
    const refList = Object.entries(c.refs)
      .map(([k, v]) => `${k}${v.optional ? '?' : '!'}${v.tag ? `<${v.tag}>` : ''}`)
      .join(', ');
    lines.push(
      `- ${c.name} (${c.file}) | props:[${propList}] | refs:[${refList}] | state:[${c.state.join(', ')}] | actions:[${c.actions.join(', ')}] | events:[${c.events.join(', ')}]`
    );
  }
  return lines.join('\n');
}

function runCli() {
  const { command, root, json, strict, compact } = parseCliArgs(process.argv.slice(2));

  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(
      [
        `ScionJS CLI v${SCION_VERSION}`,
        'Usage:',
        '  scion check   [--root <dir>] [--strict] [--json]',
        '  scion inspect [--root <dir>] [--json]',
        '  scion context [--root <dir>] [--compact]',
      ].join('\n')
    );
    return;
  }

  const report = analyzeProject(root);

  if (command === 'inspect') {
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(
        `ScionJS inspect: ${report.contracts.length} component(s), ${report.usages.length} HTML mount(s) in ${report.filesScanned} file(s).`
      );
      for (const c of report.contracts) {
        console.log(`  - ${c.name} (${c.file}): state=[${c.state.join(', ')}] actions=[${c.actions.join(', ')}]`);
      }
    }
    return;
  }

  if (command === 'context') {
    if (json) {
      console.log(JSON.stringify({ version: report.version, contracts: report.contracts }, null, 2));
    } else {
      console.log(compact ? formatCompactContext(report) : formatCompactContext(report));
    }
    return;
  }

  if (command === 'check') {
    const errors = report.diagnostics.filter((d) => d.severity === 'error');
    const warnings = report.diagnostics.filter((d) => d.severity === 'warning');
    const ok = strict ? report.diagnostics.length === 0 : errors.length === 0;

    if (json) {
      console.log(
        JSON.stringify(
          {
            ok,
            version: report.version,
            root: report.root,
            filesScanned: report.filesScanned,
            componentsFound: report.contracts.length,
            errors: errors.length,
            warnings: warnings.length,
            diagnostics: report.diagnostics,
          },
          null,
          2
        )
      );
    } else {
      if (report.diagnostics.length === 0) {
        console.log(
          `ScionJS check OK: ${report.contracts.length} component(s) verified across ${report.filesScanned} file(s).`
        );
      } else {
        for (const d of report.diagnostics) {
          const loc = d.file ? `${d.file}:${d.line ?? 1}` : '(unknown)';
          const hint = d.suggestion ? ` ${d.suggestion}` : '';
          console.log(`[${d.code}] ${d.severity.toUpperCase()} ${loc} ${d.message}${hint}`);
        }
      }
    }

    if (!ok) process.exitCode = 1;
    return;
  }

  console.error(`Unknown scion command "${command}". Run "scion help" for usage.`);
  process.exitCode = 1;
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('scion.js')) {
  runCli();
}
