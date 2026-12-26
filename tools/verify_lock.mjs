// End-to-end verification of the single-instance lock self-healing patch.
// 1) A ghost tab holding the native scoped Web Lock with no heartbeat must NOT lock out a fresh tab.
// 2) A genuinely active leader tab must still make a second tab show the follower screen.
const CDP = 'http://127.0.0.1:9333';
const TARGET = process.env.VERIFY_URL || 'http://127.0.0.1:8766/';
const SCOPED = 'caelumora-save-owner:' + new URL(TARGET).pathname;
const TAB_FILTER = new URL(TARGET).host;

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.onopen = () => resolve({
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const k = ++id;
          pending.set(k, { res, rej });
          ws.send(JSON.stringify({ id: k, method, params }));
        });
      },
      close: () => ws.close(),
    });
    ws.onerror = reject;
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
      }
    };
  });
}
async function newTab(url) {
  const r = await fetch(`${CDP}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  return r.json();
}
async function closeTab(id) {
  await fetch(`${CDP}/json/close/${id}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitForText(c, pattern, timeout = 120000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const r = await c.send('Runtime.evaluate', {
      expression: 'document.body.innerText.slice(0, 120)', returnByValue: true,
    });
    if (pattern.test(r.result?.value || '')) return r.result?.value || '';
    await sleep(1000);
  }
  return '(timeout)';
}

// Clean slate: close any previous tabs on 8766.
const initial = await fetch(`${CDP}/json/list`).then(r => r.json());
for (const t of initial.filter(t => t.type === 'page' && t.url.includes(TAB_FILTER))) await closeTab(t.id);

// Tab A: ghost holder — native Web Lock on the scoped name, runtime blocked (no heartbeat).
const ghost = await newTab(TARGET);
const gc = await connect(ghost.webSocketDebuggerUrl);
await gc.send('Network.enable');
await gc.send('Network.setBlockedURLs', { urls: ['*i18n-runtime.js*', '*/assets/*'] });
await gc.send('Page.enable');
await gc.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `try { navigator.locks.request(${JSON.stringify(SCOPED)}, () => new Promise(() => {})); } catch (e) {}`,
});
await gc.send('Page.reload', { ignoreCache: true });
await sleep(2000);
const ghostLocks = await gc.send('Runtime.evaluate', {
  expression: 'navigator.locks.query()', returnByValue: true, awaitPromise: true,
});
console.log('Ghost holds:', JSON.stringify(ghostLocks.result?.value?.held?.map(x => x.name)));

// Tab B: fresh localized build — must self-heal past the ghost lock.
const fresh = await newTab(TARGET);
const fc = await connect(fresh.webSocketDebuggerUrl);
await fc.send('Runtime.enable');
const freshText = await waitForText(fc, /苍穹晶境|已在另一个标签页打开/);
console.log('Fresh tab text:', JSON.stringify(freshText));
const freshLockScreen = /已在另一个标签页打开/.test(freshText);

// Tab C: second genuine tab — must be held as follower while Tab B is alive.
const second = await newTab(TARGET);
const sc = await connect(second.webSocketDebuggerUrl);
await sc.send('Runtime.enable');
const secondText = await waitForText(sc, /苍穹晶境|已在另一个标签页打开/);
console.log('Second tab text:', JSON.stringify(secondText));
const secondLockScreen = /已在另一个标签页打开/.test(secondText);

console.log('--- RESULT ---');
console.log('ghost-lock self-healed:', !freshLockScreen);
console.log('real multi-tab protection:', secondLockScreen);
gc.close(); fc.close(); sc.close();
await closeTab(ghost.id); await closeTab(fresh.id); await closeTab(second.id);
if (freshLockScreen || !secondLockScreen) process.exit(1);
