import glob, re, os

paths = set()
for p in glob.glob('dist/assets/*.js'):
    s = open(p, encoding='utf-8', errors='replace').read()
    for m in re.finditer(r'"(\./(?:icons|bgs|backpack|sounds)/[^"]+)"', s):
        paths.add(m.group(1))
    for m in re.finditer(r'`\$\{h\}/([^`]+)`', s):
        paths.add('./icons/gi/' + m.group(1))
    for m in re.finditer(r"'(\./(?:icons|bgs|backpack|sounds)/[^']+)'", s):
        paths.add(m.group(1))

print('icon refs', len(paths))
miss = []
for x in sorted(paths):
    rel = x[2:] if x.startswith('./') else x
    rel = rel.replace('%20', ' ')
    if not os.path.exists('dist/' + rel):
        miss.append(x)
print('MISSING', len(miss))
for x in miss:
    print(' ', x)
