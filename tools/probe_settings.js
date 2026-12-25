(async () => {
  const els = [...document.querySelectorAll('button')].map((b, i) => ({
    i, txt: b.textContent.trim().slice(0, 40), title: b.getAttribute('title'), aria: b.getAttribute('aria-label')
  })).filter(x => x.title || x.aria);
  return els.slice(0, 40);
})()
