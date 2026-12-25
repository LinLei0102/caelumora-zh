(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.getAttribute('title') === '设置');
  if (b) b.click();
  await new Promise(r => setTimeout(r, 900));
  const txt = document.body.innerText;
  const langBtns = [...document.querySelectorAll('button')].filter(x => ['简体中文', 'English'].includes(x.textContent.trim())).map(x => x.textContent.trim());
  return { langBtns, hasLangSection: txt.includes('语言'), text: txt.slice(-1800) };
})()
