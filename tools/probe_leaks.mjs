#!/usr/bin/env node
// Locate exact source contexts for leaked UI strings in dist/assets/*.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'dist', 'assets');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);

const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const limit = Number(process.env.LIMIT || 6);
const radius = Number(process.env.RADIUS || 150);
const needles = process.argv.slice(2);
const RADIUS = radius;
for (const needle of needles) {
  let count = 0;
  console.log(`\n=== ${JSON.stringify(needle)} ===`);
  for (const [f, src] of only ? files.filter(([n]) => only.test(n)) : files) {
    let pos = 0;
    while ((pos = src.indexOf(needle, pos)) >= 0) {
      count++;
      if (count <= limit) {
        const a = Math.max(0, pos - RADIUS), b = Math.min(src.length, pos + needle.length + RADIUS);
        console.log(`${f} @${pos}: ...${src.slice(a, b).replace(/\n/g, ' ')}...`);
      }
      pos += needle.length;
    }
  }
  console.log(`(total ${count})`);
}
