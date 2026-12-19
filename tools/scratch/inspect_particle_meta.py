import os, json, sys, collections

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\outputs'


def find(rel):
    for d in sorted(os.listdir(W)):
        p = os.path.join(W, d, rel)
        if os.path.exists(p):
            return p
    return None


def strings_of(path):
    d = json.load(open(path, encoding='utf-8'))
    ro = d.get('reader_output') or d
    out = []
    for t in ro.get('tables', []):
        for f in t.get('fields', []):
            if isinstance(f, dict) and isinstance(f.get('ref'), dict) and f['ref'].get('kind') == 'string':
                out.append(f['ref']['value'])
    return ro, out


for rel in ['Particle/2Kptcllist.jsfb', 'Particle/gamejptclconfig.jsfb', 'Particle/GameObjects.jsfb']:
    p = find(rel[:-5] + '.json')
    print('=' * 70)
    print(rel, '->', p)
    if not p:
        continue
    ro, ss = strings_of(p)
    print('bytes', ro.get('bytes'), 'tables', ro.get('tableCount'), 'strings', len(ss))
    uniq = list(dict.fromkeys(ss))
    print('unique strings', len(uniq))
    for s in uniq[:60]:
        print('   ', s)
