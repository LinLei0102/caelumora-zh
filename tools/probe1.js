(() => {
  const inputs = [...document.querySelectorAll('input')].map(i => ({placeholder: i.placeholder, type: i.type, value: i.value}));
  const btns = [...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean);
  return {title: document.title, lang: window.__CAELUMORA_I18N?.getLang(), inputs, btns: btns.slice(0, 50), text: document.body.innerText.slice(0, 700)};
})()
