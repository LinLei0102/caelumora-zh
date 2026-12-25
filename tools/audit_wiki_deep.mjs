#!/usr/bin/env node
// Deeply walk Wiki modal tabs via CDP and report residual English / mixed text.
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

const collect = `(() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out = []; let n;
  while ((n = w.nextNode())) {
    const t = n.textContent.trim();
    if (!/[A-Za-z]{3,}/.test(t)) continue;
    if (/^允许匿名使用统计/.test(t)) continue;
    if (t.length > 600) continue;
    out.push(t);
  }
  return [...new Set(out)];
})()`;

const clickText = t => evalJS(`(() => {
  const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(t)});
  if(b){b.click();return true;} return false;
})()`);

await clickText('百科');
await new Promise(r => setTimeout(r, 400));

const tabs = ['技能', '物品', '动作', '战斗', '系统'];
const subtabs = ['伐木', '采矿', '锻造', '钓鱼', '烹饪', '战斗', '制箭', '制作', '敏捷', '附魔', '探索', '建造', '珠宝'];
const hits = new Map();
async function snap(label) {
  const arr = await evalJS(collect) || [];
  for (const t of arr) {
    if (!hits.has(t)) hits.set(t, new Set());
    hits.get(t).add(label);
  }
}
for (const tab of tabs) {
  if (!await clickText(tab)) { console.log('MISSING TAB', tab); continue; }
  await new Promise(r => setTimeout(r, 350));
  await snap(tab);
  for (const sub of subtabs) {
    if (await clickText(sub + '›')) {
      await new Promise(r => setTimeout(r, 90));
      await snap(tab + '/' + sub);
    }
  }
}

const WHITE = /^(?:A Calma da Taverna|(?:效率|知识|幸运|坦途) (?:III|IIII)|[A-Z]{1,5}$|[\d.×%\s\+\-\/\(\)]+|(?:attackInterval|eatInterval|damagePerHit|killTime|healAmount|evasionChance|overflow|totalDR|damage|armor|evasion|base|route price|XP\(lv\).*|min\(100%.*|.+ = .*))$/;
const res = [...hits.entries()].filter(([t]) => !WHITE.test(t));
console.log('residual:', res.length);
for (const [t, where] of res) console.log(' ', JSON.stringify(t), '<-', [...where].join(','));
ws.close();
