(() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    const v = localStorage.getItem(k) || '';
    out[k] = { len: v.length, head: v.slice(0, 300) };
  }
  return out;
})()
