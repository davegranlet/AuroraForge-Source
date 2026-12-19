import os, json, subprocess, time, sys

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
ORIG = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph.js'
FAST = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-fast.js'
OUTDIR = r'C:\nt100-codebasemain\bench'
os.makedirs(OUTDIR, exist_ok=True)

def run(tool, src, out, timeout):
    t0 = time.time()
    try:
        r = subprocess.run(['node', tool, src, out, '200000'], capture_output=True, timeout=timeout)
        dt = time.time() - t0
        return dt, r.returncode, r.stderr.decode('utf-8','replace')[:300]
    except subprocess.TimeoutExpired:
        return None, 'timeout', ''

def stats(out):
    d = json.load(open(out, encoding='utf-8'))
    return d['identifier'], d['tableCount'], d['truncated'], d['bytes']

pairs = [
    ('AI/AIGOSGameObject.jsfb', 120),
    ('Roster/CharProfileTable.jsfb', 1800),
    ('Roster/CharMoveSetDataTable.jsfb', 3600),
]
# add a ~300KB and ~1MB file from slow list
slow = json.load(open(r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\slow-files.json'))
for lo, hi in [(290, 310), (900, 1100)]:
    for x in slow:
        kb = x['size']/1024
        if lo <= kb <= hi:
            pairs.append((x['rel'], 1800))
            break

for rel, timeout in pairs:
    src = os.path.join(SRC, rel.replace('/', os.sep))
    if not os.path.exists(src):
        print('MISSING', rel); continue
    kb = os.path.getsize(src)/1024
    print('=== %s (%.1f KB)' % (rel, kb))
    o = os.path.join(OUTDIR, 'o.json'); f = os.path.join(OUTDIR, 'f.json')
    for p in (o,f):
        if os.path.exists(p): os.remove(p)
    dt, rc, err = run(ORIG, src, o, timeout)
    print('  orig:', ('timeout' if dt is None else '%.2fs' % dt), 'rc', rc, err.strip()[:120])
    dt2, rc2, err2 = run(FAST, src, f, timeout)
    print('  fast:', ('timeout' if dt2 is None else '%.2fs' % dt2), 'rc', rc2, err2.strip()[:120])
    if rc == 0 and rc2 == 0:
        so = stats(o); sf = stats(f)
        print('  orig stats', so)
        print('  fast stats', sf)
        print('  stats match:', so == sf)
        if kb < 1200:
            eq = json.load(open(o,encoding='utf-8')) == json.load(open(f,encoding='utf-8'))
            print('  full JSON identical:', eq)
    if dt and dt2:
        print('  speedup: %.1fx' % (dt/dt2))
