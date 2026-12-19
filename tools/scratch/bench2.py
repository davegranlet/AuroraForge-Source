import os, json, subprocess, time, random

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
ORIG = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph.js'
FAST = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-fast.js'
OUT = r'C:\nt100-codebasemain\bench'
os.makedirs(OUT, exist_ok=True)
SLOW = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\slow-files.json'
FASTLIST = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\summary.json'

def run(tool, src, out, timeout=7200):
    t0 = time.time()
    try:
        r = subprocess.run(['node', tool, src, out, '200000'], capture_output=True, timeout=timeout)
        return time.time()-t0, r.returncode, r.stderr.decode('utf-8','replace')[:200]
    except subprocess.TimeoutExpired:
        return None, 'timeout', ''

def stats(p):
    d=json.load(open(p,encoding='utf-8'))
    return d['identifier'], d['tableCount'], d['truncated'], d['bytes']

slow = json.load(open(SLOW, encoding='utf-8'))
# pick fast-only speed samples by size bucket
buckets = [(200,260),(300,360),(500,600),(1000,1200),(2500,3000),(5500,6500),(9000,11000),(20000,32000)]
print('=== FAST-only speed by size bucket ===', flush=True)
for lo,hi in buckets:
    cand = [x for x in slow if lo <= x['size']/1024 <= hi]
    if not cand: continue
    x = max(cand, key=lambda y:y['size'])
    src = os.path.join(SRC, x['rel'].replace('/',os.sep))
    o = os.path.join(OUT,'f.json')
    if os.path.exists(o): os.remove(o)
    dt,rc,err = run(FAST, src, o)
    st = stats(o) if rc==0 else None
    print('  %-55s %7.1f KB  fast=%s rc=%s stats=%s' % (x['rel'], x['size']/1024, ('%.2fs'%dt) if dt else 'timeout', rc, st), flush=True)

print('\n=== Equivalence: orig vs fast ===', flush=True)
# AIGOS + 10 random small + one ~250KB
small = [x for x in slow if x['size'] < 100*1024]
media = [x for x in slow if 240 <= x['size']/1024 <= 280]
tests = [('AI/AIGOSGameObject.jsfb', None)]
random.seed(7)
tests += [(x['rel'], None) for x in random.sample(small, 10)]
if media: tests.append((media[0]['rel'], None))
for rel,_ in tests:
    src = os.path.join(SRC, rel.replace('/',os.sep))
    if not os.path.exists(src): print('  MISSING', rel); continue
    o=os.path.join(OUT,'o.json'); f=os.path.join(OUT,'f.json')
    for p in (o,f):
        if os.path.exists(p): os.remove(p)
    dto,rco,_ = run(ORIG, src, o)
    dtf,rcf,_ = run(FAST, src, f)
    if rco==0 and rcf==0:
        eq = json.load(open(o,encoding='utf-8')) == json.load(open(f,encoding='utf-8'))
        print('  %-50s orig=%s fast=%s identical=%s' % (rel[:50], ('%.2fs'%dto) if dto else 'TO', ('%.2fs'%dtf) if dtf else 'TO', eq), flush=True)
    else:
        print('  %-50s orig_rc=%s fast_rc=%s' % (rel, rco, rcf), flush=True)
