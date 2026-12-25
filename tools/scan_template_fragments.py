#!/usr/bin/env python3
"""Find English prose fragments inside template literals in dist/ that are not wrapped in __T."""
import glob, re, json, collections

zh = json.load(open('translations/zh_merged.json', encoding='utf-8'))
pat = re.compile(r'`((?:\\.|[^`\\])*)`')
out = collections.Counter()
samples = {}
for p in glob.glob('dist/assets/*.js'):
    s = open(p, encoding='utf-8', errors='replace').read()
    for m in pat.finditer(s):
        tpl = m.group(1)
        if '${window.__T(' in tpl:
            continue
        # split on ${...} expressions
        parts = re.split(r'\$\{[^}]*\}', tpl)
        for part in parts:
            part = part.strip()
            if not re.fullmatch(r'[A-Za-z][A-Za-z\s,.:;/()%+\-×·!?\'’]+', part):
                continue
            if len(part) < 3 or part in zh:
                continue
            if re.fullmatch(r'(?:[a-z]+:[a-z]+|[A-Z][a-z]+(?:[A-Z][a-z]+)*|https?\S*)', part):
                continue
            out[part] += 1
            samples.setdefault(part, p.split('/')[-1])
print('template prose fragments:', len(out), 'occ', sum(out.values()))
for t, c in out.most_common(160):
    print(f'{c:>3} [{samples[t]}] {t[:150]!r}')
json.dump([{'text': t, 'count': c, 'file': samples[t]} for t, c in out.most_common()],
          open('tools/untranslated_tpl.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
