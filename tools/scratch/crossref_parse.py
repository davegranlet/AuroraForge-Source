import os, json, subprocess, re
from collections import Counter

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
OUT = os.path.join(W, 'outputs')
labels = {int(x['id']): x['text'] for x in json.load(open(os.path.join(W, 'results', 'sdb-pyro-labels.json'), encoding='utf-8'))}
labels.setdefault(751290311, 'CHARLOTTE FLAIR 2')
labels.setdefault(1066873907, 'CHARLOTTE FLAIR 1')
pat = os.path.join(W, 'results', 'pyro-u32-patterns.txt')

r = subprocess.run(['rg', '-F', '-n', '--no-heading', '-f', pat, OUT, '--glob', '*.json'],
                   capture_output=True, text=True, encoding='utf-8', errors='replace')

hits = Counter()
for line in r.stdout.splitlines():
    m = re.match(r'^(.*?):(\d+):(.*)$', line)
    if not m:
        continue
    path, lineno, text = m.group(1), m.group(2), m.group(3)
    mm = re.search(r'"u32":\s*(\d+),', text)
    if not mm:
        continue
    lab = labels.get(int(mm.group(1)))
    if lab is None:
        continue
    rel = os.path.relpath(path, OUT).replace(os.sep, '/')
    hits[(rel, lab)] += 1

print('total hits:', sum(hits.values()), 'distinct:', len(hits))
print()
for (rel, lab), n in sorted(hits.items()):
    print('%3d  %-22s %s' % (n, lab, rel))
