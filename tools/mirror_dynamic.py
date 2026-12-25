#!/usr/bin/env python3
"""Mirror dynamically assembled assets (icons/gi/*.svg, sounds/**/*) from itch static host."""
import os, ssl, urllib.request, urllib.parse, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed

BASE = 'https://html-classic.itch.zone/html/16809002-2865879/'
ROOT = 'backup/original'
PROXY = 'http://127.0.0.1:7897'
ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE
op = urllib.request.build_opener(
    urllib.request.ProxyHandler({'https': PROXY, 'http': PROXY}),
    urllib.request.HTTPSHandler(context=ctx),
)

dyn = json.load(open('tools/dynamic_assets.json', encoding='utf-8'))
targets = []
for name in dyn['gi']:
    targets.append('icons/gi/' + name)
for f in dyn['sounds']:
    if f.startswith('./'):
        continue
    for ext in ('mp3', 'ogg'):
        targets.append('sounds/' + f + '.' + ext)

# Probe what formats are actually used
print('target candidates', len(targets))
ok, miss, err = [], [], []

def fetch(rel):
    url = BASE + urllib.parse.quote(rel, safe='/')
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with op.open(req, timeout=25) as r:
                data = r.read()
                if r.status == 200 and data[:5] != b'<html' and data[:9] != b'<!doctype':
                    return rel, data, None
                return rel, None, 'html/empty'
        except Exception as e:
            if attempt == 2:
                return rel, None, str(e)
            time.sleep(0.4)

with ThreadPoolExecutor(max_workers=8) as ex:
    futs = [ex.submit(fetch, t) for t in targets]
    for f in as_completed(futs):
        rel, data, e = f.result()
        if data is not None:
            out = os.path.join(ROOT, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, 'wb') as fh:
                fh.write(data)
            ok.append((rel, len(data)))
        else:
            miss.append((rel, e))

print('OK', len(ok), 'MISS', len(miss))
from collections import Counter
print('OK by ext', Counter(os.path.splitext(r)[1] for r, _ in ok))
print('OK by dir', Counter(r.split('/')[0] for r, _ in ok))
print('MISS sample', miss[:25])
json.dump({'ok': sorted(ok), 'miss': sorted(miss)}, open('tools/dynamic_mirror_result.json', 'w', encoding='utf-8'), indent=1)
