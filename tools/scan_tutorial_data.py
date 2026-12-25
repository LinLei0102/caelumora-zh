#!/usr/bin/env python3
import re, json
s = open('backup/original/assets/index-_slAfgWJ.js', encoding='utf-8').read()
zh = json.load(open('translations/zh_merged.json', encoding='utf-8'))
i = s.find('id:"bank_intro"')
start = s.rfind('[{', 0, i)
end = s.find('];', i)
seg = s[start:end]
pairs = re.findall(r'(title|description):"((?:\\.|[^"\\])*)"', seg)
print('tutorial fields', len(pairs), 'untranslated', sum(1 for _, v in pairs if v not in zh))
for k, v in pairs:
    if v not in zh:
        print(f'  {k}: {v}')
