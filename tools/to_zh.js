(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="简体中文"); if(b){b.click();return "to-zh";} return "no-zh-btn"; })()
