#!/usr/bin/env node
// Minimal CDP client: cdp.mjs [--nav URL] <js-file> [screenshot-path]
import fs from 'node:fs';
import path from 'node:path';

const PORT = 9333;
const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
const pages = targets.filter(t => t.type === 'page');
const idx = process.argv.includes('--first') ? 0 : pages.length - 1;
const page = pages[idx];
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  }
};
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}
await send('Runtime.enable');
await send('Page.enable');
let argOff = 2;
if (process.argv[2] === '--reload') {
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.navigate', { url: 'about:blank' });
  await new Promise(r => setTimeout(r, 3000));
  await send('Page.navigate', { url: page.url });
  await new Promise(r => setTimeout(r, 2500));
  argOff = 3;
}
if (process.argv[2] === '--nav') {
  await send('Page.navigate', { url: process.argv[3] });
  await new Promise(r => setTimeout(r, 2500));
  argOff = 4;
}
let expr = fs.readFileSync(process.argv[argOff], 'utf8');
if (expr.includes('__INJECT_SAVE__')) {
  const save = fs.readFileSync(path.join(process.cwd(), 'save', 'endgame-v2.34.0.json'), 'utf8');
  expr = expr.replace('__INJECT_SAVE__', JSON.stringify(save));
}
const shot = process.argv[argOff + 1];
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
console.log('RESULT:', JSON.stringify(r.result?.value ?? r.exceptionDetails, null, 2));
if (shot) {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(shot, Buffer.from(s.data, 'base64'));
  console.log('SHOT:', shot);
}
ws.close();
