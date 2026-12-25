import glob, re, collections, json

# Extract all template literals in dist JS; split into static text segments outside ${...}
# Report segments containing English prose (>=3 letters) that are not CSS/class/URL.
TPL = re.compile(r'`((?:\\.|[^`\\])*)`')
EXPR = re.compile(r'\$\{((?:[^{}]|\{[^{}]*\})*)\}')
PROSE = re.compile(r'[A-Za-z]{3,}')
NOISE = re.compile(r'(?:rgba?\(|scale[XY]|translate|rotate\(|repeat\(|fill|stroke|font-|text-|bg-|border|flex|grid|px-|py-|rounded|transition|overflow|absolute|relative|inline|items-center|justify-|pointer-events|cursor|opacity|minmax|calc\(|var\(|url\(|https?:|data:|#[0-9a-fA-F]{3,}|[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+|className|style|width|height|color|background|display|margin|padding|gap|top|left|right|bottom|transform|zIndex|svg|path|xmlns|viewBox|console|localStorage|window\.|document\.|import\(|export\{|return|function|const|let|case|switch|default|undefined|null|Math\.|Object\.|Array\.|JSON\.|error|warn|log|debug|true|false)')

hits = collections.Counter()
where = collections.defaultdict(list)
for p in sorted(glob.glob('dist/assets/*.js')):
    s = open(p, encoding='utf-8', errors='replace').read()
    for m in TPL.finditer(s):
        body = m.group(1)
        # skip whole-wrapped __T(`en`,`zh`) styles
        stripped = EXPR.sub('\x00', body)
        for seg in stripped.split('\x00'):
            if not PROSE.search(seg):
                continue
            if NOISE.search(seg):
                continue
            seg = seg.strip()
            if len(seg) < 3:
                continue
            hits[seg] += 1
            if len(where[seg]) < 2:
                where[seg].append((p.split('/')[-1], body[:160]))

print('unique prose segments', len(hits), 'occ', sum(hits.values()))
for seg, n in hits.most_common():
    print(f'{n:>3} {seg!r}  [{where[seg][0][0]}]')
