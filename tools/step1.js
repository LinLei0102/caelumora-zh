(async () => {
  const clickText = (txt) => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes(txt));
    if (b) { b.click(); return true; }
    return false;
  };
  clickText('不用了');
  const inp = document.querySelector('input[type="text"]');
  if (inp) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '旅人');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await new Promise(r => setTimeout(r, 300));
  clickText('下一步：选择模式');
  await new Promise(r => setTimeout(r, 800));
  const btns = [...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean);
  return { btns: btns.slice(0, 60), text: document.body.innerText.slice(0, 1200) };
})()
