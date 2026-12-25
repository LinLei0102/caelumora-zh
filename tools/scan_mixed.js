(() => { const lines=[...new Set(document.body.innerText.split("\n").map(s=>s.trim()).filter(Boolean))]; return lines.filter(s=>/[A-Za-z]{3,}/.test(s)&&/[一-鿿]/.test(s)).slice(0,120); })()
