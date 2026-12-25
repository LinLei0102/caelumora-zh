#!/usr/bin/env python3
import re, json
s = open('backup/original/assets/TutorialModal-BCTXgUM2.js', encoding='utf-8').read()
zh = json.load(open('translations/zh_merged.json', encoding='utf-8'))
vals = re.findall(r'"((?:\\.|[^"\\])*)"', s)
seen = []
for v in vals:
    if not re.search(r'[A-Za-z]{3,}', v): continue
    if v in zh or v in seen: continue
    if re.fullmatch(r'[a-z0-9:./_-]+', v): continue
    if any(c in v for c in ['className', 'style', 'http', 'rgba(', 'var(--', 'px', 'flex', 'text-', 'bg-']): continue
    seen.append(v)
print('untranslated tutorial strings:', len(seen))
for v in seen: print(' ', repr(v))
