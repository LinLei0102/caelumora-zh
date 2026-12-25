#!/usr/bin/env node
// Set desktop viewport and capture screenshot: node tools/shot_wide.mjs <out.png>
import fs from 'node:fs';
const PORT = 9333;
const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
const page = targets.filter(t => t.type === 'page').at(-1);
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
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id; pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params }));
});
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await new Promise(r => setTimeout(r, 800));
const r = await send('Runtime.evaluate', {
  expression: `(() => ({ imgs: document.querySelectorAll('img').length, broken: [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).length }))()`,
  returnByValue: true
});
console.log('RESULT:', JSON.stringify(r.result?.value));
const s = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(process.argv[2], Buffer.from(s.data, 'base64'));
console.log('SHOT:', process.argv[2]);
ws.close();
