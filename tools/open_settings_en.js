(() => { const b=[...document.querySelectorAll("button")].find(x=>x.getAttribute("title")==="Settings"); if(b){b.click();return "opened-settings";} return "no-settings"; })()
