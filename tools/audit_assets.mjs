#!/usr/bin/env node
// Audit all network requests on a page: cdp-audit.mjs <url>
import fs from 'node:fs';

const PORT = 9333;
const url = process.argv[2] || 'http://127.0.0.1:8766/';
const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
const page = targets.filter(t => t.type === 'page').at(-1);
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
const reqs = new Map();
const bad = [];
const failed = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  }
  if (m.method === 'Network.requestWillBeSent') {
    const r = m.params.request;
    reqs.set(m.params.requestId, { url: r.url, type: m.params.type });
  }
  if (m.method === 'Network.responseReceived') {
    const r = m.params.response;
    if (r.status >= 400 || r.status === 0) {
      bad.push({ status: r.status, url: r.url, type: m.params.type });
    }
  }
  if (m.method === 'Network.loadingFailed') {
    const meta = reqs.get(m.params.requestId);
    failed.push({ error: m.params.errorText, url: meta?.url, type: meta?.type });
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
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url });
await new Promise(r => setTimeout(r, 4000));
const r = await send('Runtime.evaluate', {
  expression: `(() => {
    const imgs = [...document.querySelectorAll('img')].map(i => ({src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth}));
    const bgs = [];
    for (const el of document.querySelectorAll('*')) {
      const b = getComputedStyle(el).backgroundImage;
      if (b && b !== 'none' && b.includes('url(')) bgs.push(b.slice(0, 200));
    }
    return { brokenImgs: imgs.filter(i => !i.ok), totalImgs: imgs.length, cssBgs: [...new Set(bgs)].slice(0, 40), text: document.body.innerText.slice(0, 300) };
  })()`,
  returnByValue: true
});
console.log('URL:', url);
console.log('BAD RESPONSES:', bad.length);
for (const b of bad) console.log(' ', b.status, b.type, b.url);
console.log('FAILED:', failed.length);
for (const f of failed) console.log(' ', f.error, f.type, f.url);
console.log('DOM IMG AUDIT:', JSON.stringify(r.result?.value, null, 2));
const out = { url, bad, failed, dom: r.result?.value };
fs.writeFileSync('tools/asset_audit.json', JSON.stringify(out, null, 2));
ws.close();
