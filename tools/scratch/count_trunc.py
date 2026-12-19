import os, json, glob, subprocess, time

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
COUNTER = r'C:\nt100-codebasemain\count_tables.js'

trunc = []
for f in glob.glob(os.path.join(W, 'results', 'slow-shard-*.json')):
    for x in json.load(open(f, encoding='utf-8')):
        if x.get('status') == 'truncated':
            trunc.append(x['rel'])
trunc = sorted(set(trunc))
print('truncated files:', len(trunc))
out = []
for rel in trunc:
    src = os.path.join(SRC, rel.replace('/', os.sep))
    t0 = time.time()
    r = subprocess.run(['node', COUNTER, src], capture_output=True, text=True)
    dt = time.time()-t0
    try:
        info = json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        info = {'tables': None, 'truncated': None, 'bytes': os.path.getsize(src), 'err': r.stderr[:200]}
    info['rel'] = rel
    info['count_seconds'] = round(dt,1)
    out.append(info)
    print('%-70s tables=%s trunc=%s %.1fs' % (rel[:70], info.get('tables'), info.get('truncated'), dt), flush=True)
with open(os.path.join(W, 'results', 'truncated-true-counts.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, indent=2)
print('written results/truncated-true-counts.json')
