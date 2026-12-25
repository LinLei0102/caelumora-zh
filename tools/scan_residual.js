(() => {
  const lines = document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean);
  const en = [...new Set(lines.filter(s => /[A-Za-z]{3,}/.test(s) && !/[一-鿿]/.test(s)))];
  return { count: en.length, lines: en.slice(0, 200) };
})()
