#!/usr/bin/env node
// Verify the live GitHub Pages deployment renders cleanly (no broken images, Chinese UI).
const PORT = 9333;
const URL = 'https://linlei0102.github.io/caelumora-zh/';
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(URL)}`, { method: 'PUT' }).then(r => r.json());
await new Promise(r => setTimeout(r, 2000));
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
const errors = [];
const failed = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    failed.push(m.params.response.status + ' ' + m.params.response.url);
  }
};
const send = (method, params = {}) => new Promise(r => {
  const i = ++id; pending.set(i, r);
  ws.send(JSON.stringify({ id: i, method, params }));
});
const q = expr => send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });

await send('Runtime.enable');
await send('Page.enable');
await send('Network.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "Object.defineProperty(navigator,'locks',{value:undefined,configurable:true});"
});
await send('Page.reload', { ignoreCache: true });
for (let i = 0; i < 25; i++) {
  await new Promise(r => setTimeout(r, 800));
  const probe = await q('document.body.innerText.length');
  if ((probe.result?.value || 0) > 100) break;
}

await q(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('title')==='设置'); if(b)b.click(); })()`);
await new Promise(r => setTimeout(r, 800));

const result = await q(`(() => {
  const imgs = [...document.querySelectorAll('img')];
  const broken = imgs.filter(x => x.complete && x.naturalWidth === 0).map(x => x.getAttribute('src'));
  const svgImages = [...document.querySelectorAll('svg image')];
  const svgBroken = svgImages.filter(x => !x.getAttribute('href')?.startsWith('data:image/svg+xml')).map(x => x.getAttribute('href'));
  return {
    url: location.href,
    title: document.title,
    textHead: document.body.innerText.slice(0, 120),
    imgs: imgs.length,
    brokenCount: broken.length,
    broken: broken.slice(0, 10),
    svgImages: svgImages.length,
    svgFallback: svgBroken.length,
    hasZhSwitch: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === '简体中文')
  };
})()`);
console.log(JSON.stringify({ ...(result.result?.value ?? result), errors, failedCount: failed.length, failed: failed.slice(0, 10) }, null, 2));
ws.close();
