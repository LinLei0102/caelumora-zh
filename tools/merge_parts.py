import json, glob, os, re

zh = {}
# core manual dictionary first
core = 'translations/zh.json'
if os.path.exists(core):
    zh.update(json.load(open(core, encoding='utf-8')))
if os.path.exists('translations/extra_core.json'):
    zh.update(json.load(open('translations/extra_core.json', encoding='utf-8')))
if os.path.exists('translations/final_polish.json'):
    zh.update(json.load(open('translations/final_polish.json', encoding='utf-8')))
if os.path.exists('translations/ui_polish.json'):
    zh.update(json.load(open('translations/ui_polish.json', encoding='utf-8')))
if os.path.exists('translations/dom_polish.json'):
    zh.update(json.load(open('translations/dom_polish.json', encoding='utf-8')))
if os.path.exists('translations/gem_polish.json'):
    zh.update(json.load(open('translations/gem_polish.json', encoding='utf-8')))
if os.path.exists('translations/description_polish.json'):
    zh.update(json.load(open('translations/description_polish.json', encoding='utf-8')))

count = 0
for pf in sorted(glob.glob('translations/parts/part_*.json')):
    m = re.search(r'part_(\d+)\.json', pf)
    n = int(m.group(1))
    bf = f'tools/batches/batch_{n:02d}.json'
    if not os.path.exists(bf):
        raise SystemExit('missing batch ' + bf)
    batch = json.load(open(bf, encoding='utf-8'))
    part = json.load(open(pf, encoding='utf-8'))
    for k, v in part.items():
        i = int(k)
        if i >= len(batch):
            raise SystemExit(f'index out of range in {pf}: {i}')
        src = batch[i]['text']
        if v is None or v == src:
            continue
        if src in zh and zh[src] != v:
            print(f'CONFLICT {src!r}: {zh[src]!r} vs {v!r}')
        zh[src] = v
        count += 1
    print(f'  {pf}: {len(part)} entries -> total {count}')

if os.path.exists('translations/wiki_polish.json'):
    zh.update(json.load(open('translations/wiki_polish.json', encoding='utf-8')))
if os.path.exists('translations/changelog_polish.json'):
    zh.update(json.load(open('translations/changelog_polish.json', encoding='utf-8')))

# strip null/empty
zh = {k: v for k, v in zh.items() if v and v != k}
with open('translations/zh_merged.json', 'w', encoding='utf-8') as f:
    json.dump(zh, f, ensure_ascii=False, indent=1, sort_keys=True)
print('merged keys', len(zh))
