(() => ({url:location.href, ct:document.contentType, root:document.documentElement?.outerHTML.slice(0,200), body:document.body?.innerHTML.slice(0,200)}))()
