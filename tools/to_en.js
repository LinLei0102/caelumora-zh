(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="English"); if(b){b.click();return "to-en";} return "no-en-btn"; })()
