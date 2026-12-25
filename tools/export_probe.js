(async () => {
  const click = (pred) => {
    const b = [...document.querySelectorAll('button')].find(pred);
    if (b) { b.click(); return true; }
    return false;
  };
  // ensure settings modal open
  if (!document.body.innerText.includes('导出存档文件')) {
    click(x => x.getAttribute('title') === '设置');
    await new Promise(r => setTimeout(r, 500));
  }
  // click the Save tab (label stored as 存档)
  click(x => x.textContent.trim() === '存档');
  await new Promise(r => setTimeout(r, 400));
  let captured = null;
  const orig = URL.createObjectURL;
  URL.createObjectURL = function (blob) { captured = blob; return orig.call(URL, blob); };
  const ok = click(x => x.textContent.includes('导出存档文件'));
  await new Promise(r => setTimeout(r, 500));
  URL.createObjectURL = orig;
  if (!captured) return { ok, captured: false, text: document.body.innerText.slice(-600) };
  const txt = await captured.text();
  return { ok, len: txt.length, txt, type: captured.type };
})()
