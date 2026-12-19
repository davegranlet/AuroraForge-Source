import io

p = r'C:\nt100-codebasemain\PARTICLE-SYSTEM-COMPLETE.md'
with io.open(p, encoding='utf-8') as fh:
    lines = fh.read().split('\n')

block = lines[1193:1195]   # rows 20 and 21 (lines 1194-1195)
row19 = lines[1195]        # row 19 (line 1196)
assert block[0].startswith('| 20 |'), block[0][:20]
assert block[1].startswith('| 21 |'), block[1][:20]
assert row19.startswith('| 19 |'), row19[:20]

new = lines[:1193] + [row19] + block + lines[1196:]
with io.open(p, 'w', encoding='utf-8', newline='\n') as fh:
    fh.write('\n'.join(new))
print('reordered; lines', len(lines), '->', len(new))
