import os, subprocess

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106\outputs'
fs = []
for r, d, files in os.walk(W):
    for n in files:
        if n == 'EntranceListData.json':
            fs.append(os.path.join(r, n))
print(fs)
for p in fs:
    print(p, os.path.getsize(p))
    txt = open(p, encoding='utf-8', errors='replace').read()
    for needle in ['"u32": 751290311', '"u32": 1066873907', 'CHARLOTTE FLAIR']:
        print('   ', repr(needle), txt.count(needle))
