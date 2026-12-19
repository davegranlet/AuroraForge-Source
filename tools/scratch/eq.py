import os, json, subprocess, time, random

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
ORIG = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph.js'
FAST = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-fast.js'
OUT = r'C:\nt100-codebasemain\bench'
os.makedirs(OUT, exist_ok=True)
ASSIGN = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\assignments\part-01.json'

files = json.load(open(ASSIGN, encoding='utf-8'))
random.seed(3)
sample = random.sample(files, 8)
# add one medium ~250KB from slow list
slow = json.load(open(r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\slow-files.json', encoding='utf-8'))
med = [x for x in slow if 240 <= x['size']/1024 <= 260]
if med: sample.append(med[0])

for x in sample:
    rel = x['rel']
    src = os.path.join(SRC, rel.replace('/', os.sep))
    o = os.path.join(OUT, 'o.json'); f = os.path.join(OUT, 'f.json')
    for p in (o, f):
        if os.path.exists(p): os.remove(p)
    t0 = time.time(); r1 = subprocess.run(['node', ORIG, src, o, '200000'], capture_output=True); d1 = time.time()-t0
    t0 = time.time(); r2 = subprocess.run(['node', FAST, src, f, '200000'], capture_output=True); d2 = time.time()-t0
    if r1.returncode == 0 and r2.returncode == 0:
        eq = json.load(open(o, encoding='utf-8')) == json.load(open(f, encoding='utf-8'))
        print('%-60s %6.1fKB orig=%6.2fs fast=%6.2fs identical=%s' % (rel[:60], x['size']/1024, d1, d2, eq), flush=True)
    else:
        print('%-60s orig_rc=%s fast_rc=%s' % (rel[:60], r1.returncode, r2.returncode), flush=True)
