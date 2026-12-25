(() => Object.keys(localStorage).map(k=>[k,(localStorage.getItem(k)||"").length]))()
