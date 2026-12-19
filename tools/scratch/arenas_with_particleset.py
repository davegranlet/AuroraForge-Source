import os
import json
import glob

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\outputs'
SRC = r'D:\forge-files\tmp-full-v116-extract-fast'

p = os.path.join(W, 'part-03', 'Arena', 'ArenaData.json')
ro = json.load(open(p, encoding='utf-8'))['reader_output']
by = {t['offset']: t for t in ro['tables']}
D = json.load(open(r'C:\nt100-codebasemain\umbrella-app\app\data\cak-known-paths.json', encoding='utf-8'))


def u64(f):
    b = f.get('bytes') or ''
    if len(b) < 16:
        return None
    return bytes.fromhex(b[:16])[::-1].hex()


for off in [71256, 70856, 9340, 6716]:
    t = by.get(off)
    print('=== row@%d' % off)
    if not t:
        continue
    for f in t['fields']:
        if f.get('present') is False:
            continue
        if f['id'] in (77, 101, 103, 104):
            h = u64(f)
            ref = f.get('ref') or {}
            v = ref.get('value') if ref.get('kind') == 'string' else (D.get(h) if h else None)
            print('   f%-3d %s' % (f['id'], v))

print()
print('=== ArenaDefinition files present in the extract ===')
base = os.path.join(SRC, 'Environment', 'ArenaDefs')
if os.path.isdir(base):
    names = [n for n in os.listdir(base) if n.lower().endswith('.jsfb')]
    for n in sorted(names):
        print('   ' + n)
else:
    print('   (no Environment/ArenaDefs directory)')
