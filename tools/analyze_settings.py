import re
s = open('backup/original/assets/SettingsModal-DI-ccu0d.js', encoding='utf-8').read()
print('i=== matches', re.findall(r'i==="([a-z-]+)"', s)[:30])
print('=== labels ===')
print(re.findall(r'label:"([^"]{2,50})"', s)[:80])
print('=== tab-like objects ===')
for m in list(re.finditer(r'\{id:"[a-z-]+",label:"[^"]+"\}', s))[:20]:
    print(' ', m.group(0))
print('=== sections with title ===')
for m in list(re.finditer(r'title:"[^"]{2,60}"', s))[:40]:
    print(' ', m.group(0))
