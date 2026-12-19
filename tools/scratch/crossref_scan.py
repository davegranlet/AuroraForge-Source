import os, json, re, sys, glob

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
SDB = r'D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Sdb\ENG.sdb'

# Build target SDB ids using the project's SDB codec via a small node call is
# unavailable here (python), so decode the record table directly is nontrivial.
# Instead, use the already-decoded names: we search for numeric ids that were
# previously observed for pyro labels in the SDB scan. We re-derive them below
# using a JS helper output file if present; otherwise fall back to known ids.

# Known label ids harvested earlier from the SDB scan (id -> text)
KNOWN = {
 0x2fa2f3b:'CORNER PYRO 05',0x442f40d:'FIREBALL RAMP PYRO 01',0x6321a81:'PYRO 01',0x709e756:'PYRO',
 0x8e9e00a:'SMOKE',0x97249c5:'STAGE PYRO 42',0x9f2715c:'RING PYRO 18',0xb5f30cf:'STAGE PYRO 28',
 0xf3012d6:'RAMP PYRO 12',0xfc27955:'RAMP PYRO 01',0x11aadccf:'CORNER PYRO 06',0x1562e975:'PYRO 02',
 0x171207f9:'FIREBALL RAMP PYRO 02',0x1832e6a1:'Smoke',0x18fda8b8:'STAGE PYRO 38',0x1a22ba31:'STAGE PYRO 41',
 0x1a50e92b:'RING PYRO 08',0x1a7683be:'ALPHA FIREWORKS',0x1c60e122:'RAMP PYRO 11',0x1c928aa1:'RAMP PYRO 02',
 575093109:'CHARLOTTE FLAIR 2',751290311:'CHARLOTTE FLAIR 2',1066873907:'CHARLOTTE FLAIR 1',113476878:'CHARLOTTE FLAIR',
}
# also decimal forms
TARGETS = {}
for k, v in KNOWN.items():
    TARGETS[k] = v
    TARGETS[k & 0xffffffff] = v

DIRS = ['Entrances', 'Cutscene', 'CreateShow', 'GMMode', 'Particle', 'Global', 'UI/Projects/CAE', 'UI/Projects/2K23_Create']

def scan_file(path, rel):
    try:
        d = json.load(open(path, encoding='utf-8'))
    except Exception:
        return []
    ro = d.get('reader_output') or {}
    hits = []
    for t in ro.get('tables', []):
        for f in t.get('fields', []):
            if not isinstance(f, dict):
                continue
            v = f.get('u32')
            if v in TARGETS:
                hits.append((rel, t.get('offset'), f.get('id'), v, TARGETS[v]))
    return hits

def main():
    all_hits = []
    files = 0
    for outroot in ['outputs/part-%02d' % i for i in range(1, 11)] + ['outputs/slow']:
        base = os.path.join(W, outroot)
        if not os.path.isdir(base):
            continue
        for r, _, fs in os.walk(base):
            for fn in fs:
                if not fn.endswith('.json'):
                    continue
                p = os.path.join(r, fn)
                rel = os.path.relpath(p, base).replace(os.sep, '/')
                if not any(rel.startswith(d + '/') or rel.startswith(d + '.') for d in DIRS):
                    continue
                files += 1
                all_hits.extend(scan_file(p, os.path.join(outroot, rel).replace(os.sep, '/')))
    print('files scanned:', files)
    print('hits:', len(all_hits))
    # aggregate by (file, label)
    from collections import Counter
    c = Counter((h[0], h[4]) for h in all_hits)
    for (f, label), n in c.most_common(100):
        print('%4d  %-28s %s' % (n, label, f))
    with open(os.path.join(W, 'results', 'crossref-pyro-hits.json'), 'w', encoding='utf-8') as fh:
        json.dump(all_hits, fh, indent=2)

if __name__ == '__main__':
    main()
