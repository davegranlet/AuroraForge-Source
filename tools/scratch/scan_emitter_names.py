import os
import re
import json
import collections

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\outputs'
AREAS = ['Arena', 'Environment', 'Particle', 'Gameplay', 'Props', 'Cutscene']
PAT = re.compile(r'[A-Za-z0-9_.\\ ]*(?:Emitter|Anchor|Socket|Attach|_Target)[A-Za-z0-9_.\\ ]*')

names = collections.defaultdict(lambda: {'files': set(), 'count': 0})

for part in sorted(os.listdir(W)):
    pbase = os.path.join(W, part)
    if not os.path.isdir(pbase):
        continue
    for area in AREAS:
        base = os.path.join(pbase, area)
        if not os.path.isdir(base):
            continue
        for r, d, fs in os.walk(base):
            for fn in fs:
                if not fn.endswith('.json'):
                    continue
                p = os.path.join(r, fn)
                try:
                    ro = json.load(open(p, encoding='utf-8')).get('reader_output') or {}
                except Exception:
                    continue
                rel = os.path.relpath(p, W).replace(os.sep, '/')
                for t in ro.get('tables', []):
                    for f in t.get('fields', []):
                        if not isinstance(f, dict) or f.get('present') is False:
                            continue
                        ref = f.get('ref') or {}
                        if ref.get('kind') != 'string':
                            continue
                        v = (ref.get('value') or '').strip()
                        if not v or len(v) > 80:
                            continue
                        if not re.search(r'emitter|anchor|socket|attach|_target', v, re.I):
                            continue
                        key = v
                        names[key]['files'].add(rel)
                        names[key]['count'] += 1

rows = sorted(names.items(), key=lambda kv: -kv[1]['count'])
print('distinct emitter/target/attachment names:', len(rows))
print()
print('%-46s %5s  %s' % ('NAME', 'USES', 'EXAMPLE FILE'))
for name, d in rows:
    ex = sorted(d['files'])[0]
    print('%-46s %5d  %s' % (name.replace('\\', '/')[:46], d['count'], ex[:80]))

out = [{'name': k, 'uses': v['count'], 'files': sorted(v['files'])} for k, v in rows]
json.dump(out, open(os.path.join(W, '..', 'results', 'emitter-names.json'), 'w', encoding='utf-8'), indent=2)
print('\nwritten results/emitter-names.json')
