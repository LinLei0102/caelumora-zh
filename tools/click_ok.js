(() => { for (const b of document.querySelectorAll("button")) if (b.textContent.includes("明白")) { b.click(); return "clicked"; } return "no btn"; })()
