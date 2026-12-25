(async () => {
  const clickText = (txt) => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes(txt));
    if (b) { b.click(); return true; }
    return false;
  };
  clickText('Confirm & Start Adventure');
  await new Promise(r => setTimeout(r, 1500));
  const btns = [...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean);
  return { url: location.href, btns: btns.slice(0, 60), text: document.body.innerText.slice(0, 1400) };
})()
