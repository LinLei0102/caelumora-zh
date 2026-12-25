#!/usr/bin/env node
// AST-based extraction of translatable string literals from Vite/React bundles.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const acorn = require('acorn');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'backup', 'original', 'assets');

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const EXCLUDE_PATH = /^(?:\.\/|\/|https?:\/\/|data:|blob:|#|@)/i;
const EXCLUDE_EXT = /\.(?:js|mjs|css|html|ico|png|jpe?g|webp|svg|gif|ogg|mp3|wav|woff2?|ttf|otf|json|txt|mp4|zip)$/i;
const EXCLUDE_CSS = /(?:\b\d+(?:\.\d+)?(?:px|rem|em)\b|rgba?\(|hsla?\(|var\(--|linear-gradient|radial-gradient|translate\(|scale\(|rotate\(|transform:|grid-template|flex-|url\(|#[0-9a-f]{3,8}\b|font-family|border-radius|solid |overflow:|position:|display:|background:|stroke=|fill=|viewBox|clip-path)/i;
const EXCLUDE_CODE = /(?:=>|function\b|return\b|console\.|localStorage|sessionStorage|JSON\.|Object\.|Array\.|Math\.|window\.|document\.|undefined|null\b|NaN\b|typeof\b|new Date|toLocaleString|querySelector|addEventListener|setItem|getItem|https?:\/\/|scaleX\(|scaleY\(|translateX\(|translateY\(|rotate\(|matrix\(|gridTemplate|data-tutorial-target)/;
const HAS_WORD = /[A-Za-z]{2,}/;
const HAS_CJK = /[\u4e00-\u9fff]/;

function isTranslatable(text) {
  if (!text || text.length > 1500 || text.length < 2) return false;
  if (!HAS_WORD.test(text) || HAS_CJK.test(text)) return false;
  if (EXCLUDE_PATH.test(text) || EXCLUDE_EXT.test(text.trim())) return false;
  if (EXCLUDE_CSS.test(text) || EXCLUDE_CODE.test(text)) return false;
  if (/^[_\W\d]+$/.test(text)) return false;
  // CSS / Tailwind class lists
  if (/^[a-z0-9:[\]/.#%_-]+(?:\s+[a-z0-9:[\]/.#%_-]+)*\s*$/i.test(text) && ((text.includes('-') && !/\s/.test(text) && /^[a-z0-9:[\]/.#%_-]+$/.test(text)) || /^\d/.test(text))) return false;
  // pure lowercase/code-like tokens (Tailwind classes, CSS values, icon keys, identifiers)
  if (/^[a-z0-9:./_-]+$/.test(text) && !/^[A-Z][a-z]+$/.test(text)) return false;
  // pure camelCase/snake_case identifiers without spaces/punctuation are usually keys
  if (/^[a-z][A-Za-z0-9_]*$/.test(text) && text.length < 32) return false;
  // pure ALL_CAPS constants
  if (/^[A-Z0-9_]+$/.test(text)) return false;
  return true;
}

function decodeJS(raw) {
  try { return JSON.parse('"' + raw.replace(/"/g, '\\"') + '"'); }
  catch { return raw.replace(/\\n/g, '\n').replace(/\\'/g, "'"); }
}

function isProtected(node, parents) {
  const info = parents.get(node);
  if (!info) return false;
  const { parent, key, index } = info;
  const pt = parent.type;
  if (pt === 'ImportDeclaration' || pt === 'ExportNamedDeclaration' || pt === 'ExportAllDeclaration') return true;
  if (pt === 'Property' && key === 'key' && !parent.computed) return true;
  if (pt === 'MemberExpression' && key === 'property' && !parent.computed) return true;
  if ((pt === 'MethodDefinition' || pt === 'PropertyDefinition') && key === 'key' && !parent.computed) return true;
  if (pt === 'SwitchCase' && key === 'test') return true;
  if (pt === 'BinaryExpression' && /^(===|!==|==|!=)$/.test(parent.operator)) return true;
  if (pt === 'CallExpression' && parent.callee?.name === 'require') return true;
  // First-argument protection: React tags, string/DOM/Map APIs whose argument is code, not display text
  if (pt === 'CallExpression' && key === 'arguments' && index === 0) {
    const c = parent.callee;
    const name = c?.name || c?.property?.name || '';
    if (/^(jsx|jsxs|createElement|createElementNS)$/.test(name)) return true;
    if (/^(replace|replaceAll|split|includes|indexOf|lastIndexOf|startsWith|endsWith|match|search|localeCompare|parseInt|parseFloat|querySelector|querySelectorAll|getAttribute|setAttribute|removeAttribute|addEventListener|removeEventListener|dispatchEvent|getItem|setItem|removeItem|test|exec|get|set|has|delete|keys|values|entries|from|of|isArray|toString)$/.test(name)) return true;
  }
  // non-display prop / style values
  if (pt === 'Property' && key === 'value' && !parent.computed) {
    const pk = String(parent.key?.value ?? parent.key?.name ?? '');
    if (/^(data-|aria-(?!label)|className|class|id|key|href|src|style|type|role|rel|target|viewBox|xmlns|iconKey|maxWidth|maxHeight|width|height|display|cursor|justifyContent|alignItems|flexDirection|fontFamily|fontSize|fontWeight|color|background|backgroundColor|border|padding|margin|gap|position|top|left|right|bottom|transform|transition|overflow|opacity|zIndex|pointerEvents|gridTemplateColumns|textAlign|whiteSpace|letterSpacing|lineHeight|boxShadow|borderRadius|stroke|fill|d|points|viewBox|size|variant|tone|severity|placement|position|direction|path|url|source|file|event|action|kind|category|status|state|tab|route|slug|code|tag|token|key)$/i.test(pk)) return true;
  }
  return false;
}

const files = walkFiles(ASSETS);
const all = [];
const unique = new Map();
let totalStrings = 0;

for (const file of files) {
  const rel = path.relative(path.join(ROOT, 'backup', 'original'), file).replace(/\\/g, '/');
  const src = fs.readFileSync(file, 'utf8');
  let ast;
  try {
    ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
  } catch (e) {
    console.error('PARSE FAIL', rel, e.message);
    continue;
  }
  const nodes = [];
  const parents = new Map();
  (function visit(n, parent, key, index) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((c, i) => visit(c, parent, key, i)); return; }
    if (typeof n.type === 'string') {
      nodes.push(n);
      if (parent) parents.set(n, { parent, key, index });
      for (const k of Object.keys(n)) {
        if (k === 'start' || k === 'end' || k === 'loc' || k === 'range') continue;
        visit(n[k], n, k);
      }
    }
  })(ast, null, null);

  for (const n of nodes) {
    if (n.type === 'Literal' && typeof n.value === 'string' && !isProtected(n, parents)) {
      totalStrings++;
      const text = decodeJS(n.raw.slice(1, -1));
      if (!isTranslatable(text)) continue;
      const ctx = src.slice(Math.max(0, n.start - 90), Math.min(src.length, n.end + 90));
      all.push({ file: rel, start: n.start, end: n.end, kind: 'string', text, ctx });
      const e = unique.get(text) || { text, count: 0, files: new Set(), samples: [] };
      e.count++; e.files.add(rel);
      if (e.samples.length < 3) e.samples.push(ctx);
      unique.set(text, e);
    } else if (n.type === 'TemplateElement' && !n.tail) {
      // raw slice inside backtick: offset = n.start + 1 for first element, otherwise after preceding }
      // Use value.raw and locate precisely by scanning the quasi
      const quasiNodes = [];
      const text = n.value.cooked ?? n.value.raw;
      if (!isTranslatable(text)) continue;
      // locate raw occurrence near n.start (acorn gives quasi start after ` or })
      const raw = n.value.raw;
      const from = Math.max(0, n.start - 2);
      const idx = src.indexOf(raw, from);
      if (idx < 0 || idx > n.start + 2) continue;
      const ctx = src.slice(Math.max(0, idx - 90), Math.min(src.length, idx + raw.length + 90));
      all.push({ file: rel, start: idx, end: idx + raw.length, kind: 'template', text, ctx });
      const e = unique.get(text) || { text, count: 0, files: new Set(), samples: [] };
      e.count++; e.files.add(rel);
      if (e.samples.length < 3) e.samples.push(ctx);
      unique.set(text, e);
    }
  }
}

const dict = [...unique.values()].map(e => ({ text: e.text, count: e.count, files: [...e.files], samples: e.samples }))
  .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));

fs.writeFileSync(path.join(ROOT, 'tools', 'extracted.json'), JSON.stringify(all, null, 1));
fs.writeFileSync(path.join(ROOT, 'tools', 'dictionary_en.json'), JSON.stringify(dict, null, 1));
console.log(`files=${files.length} totalStringLiterals=${totalStrings} candidates=${all.length} unique=${dict.length}`);
console.log('Top 30:');
for (const d of dict.slice(0, 30)) console.log(`  ${String(d.count).padStart(4)}  ${JSON.stringify(d.text.slice(0, 100))}`);
