import os, json, subprocess, re
from collections import Counter, defaultdict

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
LAB = os.path.join(W, 'results', 'sdb-pyro-labels.json')
OUT = os.path.join(W, 'outputs')

labels = {int(x['id']): x['text'] for x in json.load(open(LAB, encoding='utf-8'))}
# add Charlotte ids explicitly
labels.setdefault(751290311, 'CHARLOTTE FLAIR 2')
labels.setdefault(1066873907, 'CHARLOTTE FLAIR 1')
labels.setdefault(585307109, 'CHARLOTTE FLAIR 2')
labels.setdefault(113476878, 'CHARLOTTE FLAIR')

pat_path = os.path.join(W, 'results', 'pyro-u32-patterns.txt')
with open(pat_path, 'w', encoding='utf-8') as f:
    for i in sorted(labels):
        f.write('"u32": %d,\n' % i)

cmd = ['rg', '-F', '-n', '--no-heading', '-f', pat_path, OUT, '--glob', '*.json']
print('running rg...')
r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
print('rg rc:', r.returncode, 'lines:', len(r.stdout.splitlines()))
hits = Counter()
per_file = defaultdict(set)
for line in r.stdout.splitlines():
    # path:line:text
    parts = line.split(':', 2)
    if len(parts) < 3:
        continue
    path, lineno, text = parts
    m = re.search(r'"u32":\s*(\d+),', text)
    if not m:
        continue
    v = int(m.group(1))
    label = labels.get(v)
    if label is None:
        continue
    rel = os.path.relpath(path, OUT).replace(os.sep, '/')
    hits[(rel, label)] += 1
    per_file[rel].add(label)

print('total matched lines:', sum(hits.values()))
print('distinct (file,label):', len(hits))
print()
for (rel, label), n in hits.most_common(200):
    print('%4d  %-26s %s' % (n, label, rel))

with open(os.path.join(W, 'results', 'crossref-pyro-full.json'), 'w', encoding='utf-8') as f:
    json.dump([{'file': k[0], 'label': k[1], 'count': v} for k, v in hits.items()], f, indent=2)
print('\nwritten results/crossref-pyro-full.json')
