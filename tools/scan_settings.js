(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.getAttribute('title') === '设置');
  if (b) b.click();
  await new Promise(r => setTimeout(r, 800));
  const lines = document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean);
  const en = [...new Set(lines.filter(s => /[A-Za-z]{3,}/.test(s) && !/[一-鿿]/.test(s)))];
  return { count: en.length, lines: en.slice(0, 200) };
})()
