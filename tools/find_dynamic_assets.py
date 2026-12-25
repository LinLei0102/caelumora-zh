#!/usr/bin/env python3
import glob, re, json, os

ROOT = 'backup/original/assets'
gi = set()
sounds = set()
other = set()
for p in glob.glob(ROOT + '/*.js'):
    s = open(p, encoding='utf-8', errors='replace').read()
    # ${h}/xxx.svg
    for m in re.findall(r'\$\{h\}/([A-Za-z0-9_.-]+)', s):
        gi.add(m)
    for m in re.findall(r'[\'"]\.?/?icons/gi/([A-Za-z0-9_.-]+)', s):
        gi.add(m)
    # any ${...}/xxx.ext where ext is svg/webp/png/jpg/mp3/ogg
    for m in re.findall(r'\$\{[A-Za-z_$][\w$]*\}/([A-Za-z0-9_./-]+\.(?:svg|webp|png|jpg|mp3|ogg))', s):
        other.add(m)
    # sound file entries
    for m in re.findall(r'file:\s*["\']([A-Za-z0-9_./-]+)["\']', s):
        sounds.add(m)

print('gi names', len(gi), sorted(gi))
print('other dynamic', len(other), sorted(other)[:60])
print('sound file entries', len(sounds))
print(sorted(sounds))
json.dump({'gi': sorted(gi), 'other': sorted(other), 'sounds': sorted(sounds)},
          open('tools/dynamic_assets.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
