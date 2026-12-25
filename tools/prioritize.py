import json, collections, re
e = json.load(open('tools/extracted.json', encoding='utf-8'))
d = {x['text']: x for x in json.load(open('tools/dictionary_en.json', encoding='utf-8'))}

# classify by context / source
cats = collections.Counter()
by_cat = collections.defaultdict(set)
for it in e:
    t = it['text']
    ctx = it['ctx']
    f = it['file']
    if 'sections:[{type:"' in ctx or 'v2.' in t[:6] or 'v1.' in t[:6] or 'v0.' in t[:6]:
        cat = 'patch_notes'
    elif 'SettingsModal' in f:
        cat = 'settings'
    elif 'Wiki' in f or 'wiki' in f:
        cat = 'wiki'
    elif re.search(r'children:"|placeholder:"|aria-label:"', ctx):
        cat = 'ui'
    else:
        cat = 'data'
    cats[cat] += 1
    by_cat[cat].add(t)
print('occurrences by category:', dict(cats))
for k, v in by_cat.items():
    print(f'  {k:14} unique={len(v):5} chars={sum(len(x) for x in v):7}')
all_t = set(d.keys())
print('TOTAL unique', len(all_t), 'chars', sum(len(x) for x in all_t))
# how many are already translated
zh = json.load(open('translations/zh.json', encoding='utf-8'))
print('already translated unique', sum(1 for t in all_t if t in zh))
