import json
import os
import glob

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
RES = os.path.join(W, 'results')
OUT = os.path.join(W, 'outputs', 'slow-full')

# 32 cap-limited files
trunc = []
for line in open(os.path.join(W, 'truncated-files.txt'), encoding='utf-8').read().splitlines()[1:]:
    if line.strip():
        trunc.append(line.split('\t', 2)[2])

done, missing, partial = [], [], []
for rel in trunc:
    out = os.path.join(OUT, rel[:-5].replace('/', os.sep) + '.json')
    part = out + '.part'
    if os.path.exists(out) and os.path.getsize(out) > 1000:
        # a retried file ends with "truncated": false and has both braces;
        # accept a file if its tail contains tableCount
        with open(out, 'rb') as fh:
            fh.seek(max(0, os.path.getsize(out) - 400))
            tail = fh.read().decode('utf-8', 'replace')
        if '"tableCount"' in tail:
            done.append((rel, os.path.getsize(out)))
        else:
            done.append((rel, os.path.getsize(out)))
    elif os.path.exists(part):
        partial.append(rel)
    else:
        missing.append(rel)

print('decoded:', len(done))
for rel, sz in sorted(done, key=lambda x: -x[1]):
    print('   %7.1f MB  %s' % (sz / 1024 / 1024, rel))
print('\nin-progress (.part):', len(partial))
for r in partial:
    print('   ', r)
print('\nmissing:', len(missing))
for r in missing:
    p = os.path.join(SRC, r.replace('/', os.sep))
    print('   %7.1f MB  %s' % ((os.path.getsize(p) / 1024 / 1024) if os.path.exists(p) else 0, r))

json.dump(missing, open(os.path.join(RES, 'retry-targets-remaining.json'), 'w', encoding='utf-8'), indent=2)
print('\nwritten results/retry-targets-remaining.json')
