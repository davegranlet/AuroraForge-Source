import json
import re
import collections

p = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\results\sdb-pyro-labels.json'
labels = json.load(open(p, encoding='utf-8'))
print('total labels', len(labels))

groups = collections.defaultdict(list)
for x in labels:
    t = x['text']
    m = re.match(r'^(RAMP|STAGE|RING|CORNER)\s+PYRO\s+(\d+)$', t, re.I)
    if m:
        groups[m.group(1).upper() + ' PYRO'].append((int(m.group(2)), x['id'], t))
        continue
    m = re.match(r'^(.*?)\s*(\d+)$', t)
    key = m.group(1).strip().upper() if m else t.upper()
    groups[key[:28]].append((int(m.group(2)) if m else 0, x['id'], t))

for k in sorted(groups, key=lambda k: -len(groups[k])):
    v = sorted(groups[k])
    nums = [a for a, _, _ in v if a]
    rng = ('%d..%d' % (min(nums), max(nums))) if nums else '-'
    print('%-28s n=%-3d numRange=%-8s sample=%s' % (k, len(v), rng, [t for _, _, t in v[:4]]))

pyro_pos = {k: v for k, v in groups.items() if k.endswith('PYRO')}
total_pos = sum(len(v) for v in pyro_pos.values())
print('\npositional PYRO labels:', total_pos, {k: len(v) for k, v in pyro_pos.items()})
print('total 2K19-style positions (17+42+18+11=88):', total_pos == 88)
