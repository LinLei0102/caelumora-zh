import json, os, re

d = json.load(open('tools/dictionary_en.json', encoding='utf-8'))
zh = json.load(open('translations/zh.json', encoding='utf-8'))
os.makedirs('tools/batches', exist_ok=True)
os.makedirs('translations/parts', exist_ok=True)

def lone_surrogate(s):
    return bool(re.search(r'(?<![\ud800-\udbff])[\udc00-\udfff]|[\ud800-\udbff](?![\udc00-\udfff])', s))

todo = [x for x in d if x['text'] not in zh and not lone_surrogate(x['text'])]
def key(x):
    t = x['text']; L = len(t)
    tier = 0 if L <= 30 and x['count'] >= 2 else 1 if L <= 80 else 2 if L <= 160 else 3
    return (tier, -x['count'], L)
todo.sort(key=key)
N = 220
for i in range(0, len(todo), N):
    chunk = todo[i:i+N]
    out = [{'text': x['text'], 'count': x['count'],
            'ctx': re.sub(r'[\ud800-\udfff]', '', x['samples'][0][-160:] if x['samples'] else '')} for x in chunk]
    with open(f'tools/batches/batch_{i//N+1:02d}.json', 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
print('todo', len(todo), 'batches', (len(todo)+N-1)//N)
