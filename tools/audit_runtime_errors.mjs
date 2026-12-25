#!/usr/bin/env node
// Collect runtime exceptions while exercising main panels: node tools/audit_runtime_errors.mjs
import fs from 'node:fs';

const PORT = 9333;
const AUDIT_URL = 'http://127.0.0.1:8768/';
// Reuse the long-lived 8768 audit tab: navigating/recreating it would trip the
// game's Web Locks single-tab guard.
const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
const page = targets.filter(t => t.type === 'page' && t.url.startsWith(AUDIT_URL)).at(-1);
if (!page) throw new Error('Open ' + AUDIT_URL + ' in the CDP browser before auditing');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push({ text: d.text, desc: d.exception?.description?.slice(0, 300), url: d.url });
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push({ console: m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300) });
  }
};
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id; pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params }));
});
await send('Runtime.enable');
await send('Page.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
// Bypass the game's Web Locks single-tab guard in this audit tab only.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "Object.defineProperty(navigator,'locks',{value:undefined,configurable:true});"
});
await send('Page.reload', { ignoreCache: true });
await new Promise(r => setTimeout(r, 3000));
const panels = ['技能树', '百科', '商店', '角色', '金库', '编年史', '助手', '转生', '任务', '增益'];
for (const label of panels) {
  await send('Runtime.evaluate', {
    expression: `(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(label)}); if(b) b.click(); })()`
  });
  await new Promise(r => setTimeout(r, 350));
}
await new Promise(r => setTimeout(r, 800));
console.log('RUNTIME ERRORS:', errors.length);
for (const e of errors.slice(0, 30)) console.log(' ', JSON.stringify(e));
ws.close();
