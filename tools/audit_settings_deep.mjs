#!/usr/bin/env node
// Open Settings -> Changelog via CDP and report residual English leaf text.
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
const evalJS = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;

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

const clickText = t => evalJS(`(() => {
  const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(t)});
  if(b){b.click();return true;} return false;
})()`);

await evalJS(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('title')==='设置'); if(b)b.click(); })()`);
await new Promise(r => setTimeout(r, 300));
if (!await clickText('更新日志')) throw new Error('Changelog tab not found');
await new Promise(r => setTimeout(r, 500));

const arr = await evalJS(`(() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out = []; let n;
  while ((n = w.nextNode())) {
    const t = n.textContent.trim();
    if (/[A-Za-z]{3,}/.test(t) && t.length < 600) out.push(t);
  }
  return [...new Set(out)];
})()`) || [];
const WHITE = /^(?:A Calma da Taverna|English|Google Analytics.*|允许匿名使用统计.*|单键快捷键.*|Steam Cloud.*|Discord.*|桌面存档镜像至 Steam Cloud.*|游戏由「Just Another Idle」.*|游戏更名为「Caelumora」.*|侧栏游戏内音乐播放器.*|修复敏捷食物面板中食物名称错误.*|敏捷食物面板中的已装备食物名.*)$/;
const res = arr.filter(t => /[A-Za-z]{4,}\s+[A-Za-z]{3,}/.test(t) && !WHITE.test(t));
console.log('changelog residual:', res.length);
for (const t of res) console.log(' ', JSON.stringify(t));
ws.close();
