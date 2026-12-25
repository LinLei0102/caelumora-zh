#!/usr/bin/env node
// A/B regression: revert all localization patches in dist/ and prove byte-identical to backup/original.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIG = path.join(ROOT, 'backup', 'original');
const DIST = path.join(ROOT, 'dist');

const SWITCH_JSX = 'e.jsxs("div",{children:[e.jsx("h3",{className:"text-lg font-bold mb-4",style:{color:"var(--text-primary)"},children:window.__T("Language","语言")}),e.jsxs("div",{className:"flex gap-2",children:[e.jsx("button",{onClick:()=>window.__CAELUMORA_I18N.setLang("zh"),className:"tinted-chip px-4 py-2 font-semibold",children:"简体中文"}),e.jsx("button",{onClick:()=>window.__CAELUMORA_I18N.setLang("en"),className:"tinted-chip px-4 py-2 font-semibold",children:"English"})]})]}),';
const BRIDGE = '<script defer src="https://static.itch.io/htmlgame.js" type="text/javascript"></script>';

function revert(src, file) {
  if (file.endsWith('.js')) {
    src = src.replace(SWITCH_JSX, '');
    // revert Xg() skill-speed template (nested backticks in the English branch)
    src = src.split('return(window.__T(`+${t}% ${e.skill?`${e.skill} `:""}Action Speed`,`+${t}% ${e.skill?window.__TD(e.skill)+" ":""}动作速度`))')
      .join('return`+${t}% ${e.skill?`${e.skill} `:""}Action Speed`');
    // revert template segment ${window.__T("en","zh")} -> raw en text
    src = src.replace(/\$\{window\.__T\(("(?:\\.|[^"\\])*"),"(?:\\.|[^"\\])*"\)\}/g, (m, en) => JSON.parse(en));
    // revert glued closing-paren segment (level-perk label)
    src = src.replace(/\$\{window\.__T\("\)","）"\)\}/g, ')');
    // revert double-quoted __T("en","zh") -> "en"
    src = src.replace(/window\.__T\(("(?:\\.|[^"\\])*"),"(?:\\.|[^"\\])*"\)/g, (m, en) => en);
    // revert single-quoted __T('en',"zh") -> 'en'
    src = src.replace(/window\.__T\(('(?:\\.|[^'\\])*'),"(?:\\.|[^"\\])*"\)/g, (m, en) => en);
    // revert template __T(`en`,`zh`) -> `en`
    src = src.replace(/window\.__T\(`((?:\\.|[^`\\])*)`,`(?:\\.|[^`\\])*`\)/g, (m, en) => '`' + en + '`');
    // revert guard parentheses for glued `return` replacements: return("en") -> return"en"
    src = src.replace(/return\(("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)\)/g, (m, lit) => 'return' + lit);
    src = src.replace(/return\((`(?:\\.|[^`\\])*`)\)/g, (m, lit) => 'return' + lit);
    // revert dynamic label wrappers __TD(expr) / __TL(expr) -> expr (balanced parens)
    let out = '', i = 0;
    while (true) {
      let k = -1, markerLen = 12;
      for (let p = i; p < src.length; p++) {
        const q = src.indexOf('window.__TD(', p), r = src.indexOf('window.__TL(', p);
        const cand = q < 0 ? r : r < 0 ? q : Math.min(q, r);
        if (cand < 0) break;
        if (cand === 0 || !/[A-Za-z0-9_$]/.test(src[cand - 1])) { k = cand; break; }
      }
      if (k < 0) { out += src.slice(i); break; }
      out += src.slice(i, k);
      let depth = 1, j = k + markerLen;
      while (j < src.length && depth > 0) {
        if (src[j] === '(') depth++;
        else if (src[j] === ')') depth--;
        j++;
      }
      out += src.slice(k + markerLen, j - 1);
      i = j;
    }
    src = out;
  } else if (file === 'index.html') {
    src = src.replace(/  <script src="\.\/i18n-runtime\.js(?:\?v=[0-9a-f]+)?"><\/script>\n/, '');
    src = src.replace(/(\.\/assets\/[^"]+)\?v=[0-9a-f]+/g, '$1');
    src = src.replace('<title>苍穹晶境 — 魔法自天穹结晶之处</title>', '<title>Caelumora</title>');
    src = src + BRIDGE;
  }
  return src;
}

function walk(dir, base, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(base, p).replace(/\\/g, '/');
    if (e.isDirectory()) walk(p, base, out);
    else if (!e.name.startsWith('_mirror_')) out.push(rel);
  }
  return out;
}

const files = walk(ORIG, ORIG);
let diffs = 0, checked = 0;
for (const rel of files) {
  const op = path.join(ORIG, rel);
  const dp = path.join(DIST, rel);
  if (!fs.existsSync(dp)) { console.log('MISSING in dist:', rel); diffs++; continue; }
  const a = fs.readFileSync(op, 'utf8');
  const b = revert(fs.readFileSync(dp, 'utf8'), rel);
  checked++;
  if (a !== b) {
    diffs++;
    console.log('DIFF:', rel, 'origLen=', a.length, 'revertedLen=', b.length);
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    console.log('  first diff at', i);
    console.log('  ORIG:', JSON.stringify(a.slice(Math.max(0, i - 60), i + 120)));
    console.log('  REV :', JSON.stringify(b.slice(Math.max(0, i - 60), i + 120)));
  }
}
const extra = walk(DIST, DIST).filter(f => !files.includes(f));
console.log(`A/B regression: ${checked} files checked, ${diffs} diffs, ${extra.length} extra files (${extra.join(', ')})`);
if (diffs > 0) process.exit(1);
