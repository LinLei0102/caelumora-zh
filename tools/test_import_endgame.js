(async () => {
  const save = __INJECT_SAVE__;
  const click = (pred) => {
    const b = [...document.querySelectorAll('button')].find(pred);
    if (b) { b.click(); return true; }
    return false;
  };
  if (!document.body.innerText.includes('导入存档文件')) {
    click(x => x.getAttribute('title') === '设置');
    await new Promise(r => setTimeout(r, 400));
  }
  click(x => x.textContent.trim() === '存档');
  await new Promise(r => setTimeout(r, 300));
  let captured = null;
  const origClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file') captured = this;
    return origClick.call(this);
  };
  const ok = click(x => x.textContent.includes('导入存档文件'));
  HTMLInputElement.prototype.click = origClick;
  if (!captured) return { ok, captured: false };
  const dt = new DataTransfer();
  dt.items.add(new File([save], 'endgame-v2.34.0.json', { type: 'application/json' }));
  captured.files = dt.files;
  captured.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise(r => setTimeout(r, 500));
  return { ok, captured: true, fileLen: captured.files[0]?.size };
})()
