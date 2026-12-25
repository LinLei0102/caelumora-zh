#!/usr/bin/env node
// Collect residual English leaf text across main panels via CDP.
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
const evalJS = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.value;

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

const collect = `(() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out = []; let n;
  while ((n = w.nextNode())) {
    const t = n.textContent.trim();
    if (!/[A-Za-z]{3,}/.test(t)) continue;
    if (/^允许匿名使用统计/.test(t)) continue;
    if (t.length > 400) continue;
    out.push(t);
  }
  return [...new Set(out)];
})()`;

const counts = new Map();
async function snap(label) {
  const arr = await evalJS(collect) || [];
  for (const t of arr) counts.set(t, (counts.get(t) || 0) + 1);
}

await snap('MAIN');
const panels = ['技能树', '百科', '商店', '角色', '金库', '编年史', '助手', '转生', '任务', '增益', '战斗', '地图', '探索', '掉落'];
for (const label of panels) {
  await evalJS(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(label)}); if(b) b.click(); })()`);
  await new Promise(r => setTimeout(r, 320));
  await snap(label);
  // close any modal via Escape or close button
  await evalJS(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='✕'||x.getAttribute('aria-label')==='Close'); if(b)b.click(); })()`);
  await new Promise(r => setTimeout(r, 120));
}
const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
fs.writeFileSync('tools/dom_en.json', JSON.stringify(sorted, null, 1));
console.log('unique residual English leaf strings:', sorted.length);
for (const [t, c] of sorted) console.log(String(c).padStart(3), JSON.stringify(t));
ws.close();
