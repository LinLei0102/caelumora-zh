import json, re, collections
d = json.load(open('tools/dictionary_en.json', encoding='utf-8'))
e = json.load(open('tools/extracted.json', encoding='utf-8'))
print('unique', len(d), 'occurrences', len(e))
by_file = collections.Counter(x['file'] for x in e)
print('top files:')
for k, v in by_file.most_common(15): print(f'  {v:>6} {k}')
lens = collections.Counter()
for x in d:
    L = len(x['text'])
    lens['<10' if L < 10 else '10-30' if L < 30 else '30-80' if L < 80 else '80-200' if L < 200 else '>=200'] += 1
print('length buckets', dict(lens))
print('total chars', sum(len(x['text']) for x in d))
# sample 50 medium strings
import random
random.seed(42)
print('=== sample 60 ===')
for x in random.sample([x for x in d if 10 <= len(x['text']) <= 160], 60):
    print(f'  {x["count"]:>3} {x["text"]!r}')
