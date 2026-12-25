#!/usr/bin/env node
// Walk AST of dist JS bundles and list bare English string literals not wrapped in __T.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const acorn = require('acorn');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations/zh_merged.json'), 'utf8'));
const only = process.argv[2] || '';
const dir = path.join(ROOT, 'dist/assets');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js') && (!only || f.includes(only)));
const bare = new Map();

function visit(node, fn) {
  if (!node || typeof node !== 'object') return;
  fn(node);
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (Array.isArray(v)) {
      for (const item of v) if (item && typeof item === 'object' && item.type) visit(item, fn);
    } else if (v && typeof v === 'object' && v.type) {
      visit(v, fn);
    }
  }
}

for (const f of files) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  const translatedNodes = new Set();
  visit(ast, n => {
    if (n.type === 'CallExpression') {
      const c = n.callee;
      if (c && c.type === 'MemberExpression' &&
          c.object.type === 'Identifier' && c.object.name === 'window' &&
          c.property.name === '__T') {
        for (const a of n.arguments) translatedNodes.add(a);
      }
    }
  });
  visit(ast, n => {
    if (translatedNodes.has(n)) return;
    let t = null;
    if (n.type === 'Literal' && typeof n.value === 'string') t = n.value;
    else if (n.type === 'TemplateLiteral' && n.expressions.length === 0) t = n.quasis[0].value.cooked;
    if (t === null) return;
    if (zh[t]) return;
    if (t.length < 16 || !/\s/.test(t) || !/[a-zA-Z]{3,}/.test(t)) return;
    if (/[\u4e00-\u9fff]/.test(t)) return;
    if (/(?:px-|py-|bg-|flex |grid |rounded|transition|space-|w-\d|h-\d|font-|items-|justify-|overflow-|absolute|relative|opacity-|shadow-|gap-|border-|cursor-|text-\[|default-src|width=device|data:image|^[MmLlHhVvCcZz\d\s\-\.,]+$)/.test(t)) return;
    if (/^(?:[A-Za-z0-9_]+_)+[A-Za-z0-9_]+$/.test(t)) return;
    if (!bare.has(t)) bare.set(t, f);
  });
}

console.log('bare English literals:', bare.size);
let i = 0;
for (const [t, f] of bare) console.log(String(++i).padStart(3) + ' ' + f + ' ' + JSON.stringify(t));
