#!/usr/bin/env python3
"""Compare every asset-like path referenced in JS/CSS against mirrored files."""
import glob, re, os, json

ROOT = 'backup/original'
EXT = r'(?:webp|svg|png|jpe?g|gif|ico|ogg|mp3|wav|woff2?|ttf|json|css|js)'
pat = re.compile(r'["\'`]((?:\./)?[A-Za-z0-9_@./% -]+\.' + EXT + r')["\'`]')

refs = set()
for p in glob.glob(ROOT + '/assets/*'):
    if not p.endswith(('.js', '.css')):
        continue
    s = open(p, encoding='utf-8', errors='replace').read()
    for m in pat.findall(s):
        r = m.lstrip('./')
        if r.startswith(('http', 'data:')) or '..' in r:
            continue
        if re.search(r'[A-Za-z]:[0-9]|src/|meta/', r):
            continue
        refs.add(r)

have = set()
for dp, dn, fn in os.walk(ROOT):
    for f in fn:
        if f.startswith('_mirror_'):
            continue
        rel = os.path.relpath(os.path.join(dp, f), ROOT).replace('\\', '/')
        have.add(rel)

missing = sorted(r for r in refs if r not in have)
print('refs', len(refs), 'have', len(have), 'missing', len(missing))
for r in missing:
    print(' ', r)
json.dump(missing, open('tools/all_missing_paths.json', 'w', encoding='utf-8'), indent=1)
