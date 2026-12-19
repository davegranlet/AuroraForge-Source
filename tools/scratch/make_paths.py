import os, json, hashlib, csv

BASE = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs'
SORTED = 'C:/nt100-codebasemain/sorted_jsfb_list.json'
files = json.load(open(SORTED))
OUTDIR = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106'

# 1) plain text: one full output path per line
txt_lines = []
# manifests first
for w in range(1, 7):
    txt_lines.append(BASE + '/worker-%02d/manifest-worker-%02d.json' % (w, w))
for idx, rel in enumerate(files):
    w = idx % 6
    out_rel = rel.replace('.jsfb', '.json')
    txt_lines.append(BASE + '/worker-%02d/%s' % (w + 1, out_rel))
with open(os.path.join(OUTDIR, 'DECODED-FILES-PATHS.txt'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(p.replace('/', '\\') for p in txt_lines) + '\n')

# 2) CSV with source, output, worker, method, size, sha
rows = []
for idx, rel in enumerate(files):
    w = idx % 6
    out_rel = rel.replace('.jsfb', '.json')
    out_path = BASE + '/worker-%02d/%s' % (w + 1, out_rel)
    method = 'owner-semantic' if rel in ('Roster/CharMoveSetDataTable.jsfb', 'MoveData/CAMMoveData.jsfb') else 'structural'
    try:
        size = os.path.getsize(out_path)
    except Exception:
        size = ''
    rows.append([rel, out_path.replace('/', '\\'), 'worker-%02d' % (w + 1), method, size])
csv_path = os.path.join(OUTDIR, 'DECODED-FILES-INDEX.csv')
with open(csv_path, 'w', encoding='utf-8', newline='') as f:
    wtr = csv.writer(f)
    wtr.writerow(['source_relative_path', 'decoded_output_full_path', 'worker', 'method', 'output_bytes'])
    wtr.writerows(rows)

print('Wrote', os.path.join(OUTDIR, 'DECODED-FILES-PATHS.txt'))
print('Wrote', csv_path)
print('Total entries:', len(rows))
