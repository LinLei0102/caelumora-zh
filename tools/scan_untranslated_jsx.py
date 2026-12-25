#!/usr/bin/env python3
"""Find JSX children / display literals still in English in dist/."""
import glob, re, json, collections

zh = json.load(open('translations/zh_merged.json', encoding='utf-8'))

pat = re.compile(r'children\s*:\s*(?:"((?:\\.|[^"\\])*)"|\'((?:\\.|[^\'\\])*)\'|`((?:\\.|[^`\\])*)`)')
out = collections.Counter()
samples = {}
for p in glob.glob('dist/assets/*.js'):
    s = open(p, encoding='utf-8', errors='replace').read()
    for m in pat.finditer(s):
        t = next((g for g in m.groups() if g is not None), '')
        if not re.search(r'[A-Za-z]{2,}', t):
            continue
        if t in zh:
            continue
        # skip pure CSS / paths / keys / identifiers
        if re.fullmatch(r'[a-z0-9:./_-]+', t):
            continue
        if t.startswith(('http', 'src/', './', 'data:')):
            continue
        out[t] += 1
        samples.setdefault(t, p.split('/')[-1])

print('untranslated JSX display literals:', len(out), 'occurrences', sum(out.values()))
for t, c in out.most_common(200):
    print(f'{c:>3} [{samples[t]}] {t[:160]!r}')
json.dump([{'text': t, 'count': c, 'file': samples[t]} for t, c in out.most_common()],
          open('tools/untranslated_jsx.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
