import json, sys
n = int(sys.argv[1])
b = json.load(open(f'tools/batches/batch_{n:02d}.json', encoding='utf-8'))
start = int(sys.argv[2]) if len(sys.argv) > 2 else 0
end = int(sys.argv[3]) if len(sys.argv) > 3 else len(b)
for i in range(start, min(end, len(b))):
    print(f'{i}|{b[i]["text"]}')
