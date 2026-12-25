import json, re, collections

zh = json.load(open('translations/zh_merged.json', encoding='utf-8'))
issues = []
for en, v in zh.items():
    a = set(re.findall(r'\$\{[^}]*\}|%[sd]|\{\d+\}|\\n', en))
    b = set(re.findall(r'\$\{[^}]*\}|%[sd]|\{\d+\}|\\n', v))
    if a != b:
        issues.append(('PLACEHOLDER', en, v, sorted(a ^ b)))
    # emoji preservation
    ea = re.findall(r'[\U0001F300-\U0001FAFF☀-➿]', en)
    eb = re.findall(r'[\U0001F300-\U0001FAFF☀-➿]', v)
    if sorted(ea) != sorted(eb):
        issues.append(('EMOJI', en, v, (ea, eb)))

print('checked', len(zh), 'issues', len(issues))
for kind, en, v, diff in issues[:60]:
    print(f'[{kind}] {en!r} -> {v!r} diff={diff}')
