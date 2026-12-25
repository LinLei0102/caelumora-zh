#!/usr/bin/env node
// Preview rendered Chinese around shared function-word fragments to spot unnatural literal translations.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(ROOT, 'dist', 'assets');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
const zhDict = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'zh_merged.json'), 'utf8'));

function preview(src, pos) {
  const a = Math.max(0, pos - 170), b = Math.min(src.length, pos + 170);
  return src.slice(a, b)
    .replace(/window\.__T\(("(?:\\.|[^"\\])*"),("(?:\\.|[^"\\])*")\)/g, (m, en, cn) => JSON.parse(cn))
    .replace(/\$\{window\.__T\(("(?:\\.|[^"\\])*"),("(?:\\.|[^"\\])*")\)\}/g, (m, en, cn) => JSON.parse(cn))
    .replace(/\s+/g, ' ');
}

const targets = process.argv.slice(2);
for (const needle of targets) {
  const cn = zhDict[needle];
  console.log(`\n=== ${JSON.stringify(needle)} -> ${JSON.stringify(cn)} ===`);
  const marker = `window.__T(${JSON.stringify(needle)},${JSON.stringify(cn)})`;
  let total = 0;
  const seen = new Set();
  for (const [f, src] of files) {
    let pos = 0;
    while ((pos = src.indexOf(marker, pos)) >= 0) {
      total++;
      const p = preview(src, pos);
      if (seen.size < 12 && !seen.has(p.slice(60, 160))) {
        seen.add(p.slice(60, 160));
        console.log(`  ${f}: ...${p}...`);
      }
      pos += marker.length;
    }
  }
  console.log(`  (total ${total} occurrences)`);
}
