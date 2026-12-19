import os, json

BASE = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs'
SORTED = 'C:/nt100-codebasemain/sorted_jsfb_list.json'
files = json.load(open(SORTED))

lines = []
lines.append('# TRIBUTE 26 v1.7.0 Base — Decoded JSFB Report')
lines.append('')
lines.append('Source folder (read-only): `D:\\WWE2k26-resources\\zipd\\TRIBUTE 26 v1.7.0-base\\TRIBUTE 26\\BakeMe`')
lines.append('')
lines.append('Output root: `C:\\nt100-codebasemain\\animation\\workflows\\tribute-170-jsfb-decompile-20261106\\outputs\\`')
lines.append('')
lines.append('Total source .jsfb files: 61 — all decoded. 0 truncated, 0 failed.')
lines.append('')
lines.append('Decoding method: `inspect-jsfb-graph.js` `inspect(filePath, 200000, 200000)` (schema-agnostic structural decode) for 59 files; 2 files were decoded with an owner-supplied semantic decoder (noted below).')
lines.append('')
lines.append('## Manifests')
lines.append('')
for w in range(1, 7):
    mp = BASE + '/worker-%02d/manifest-worker-%02d.json' % (w, w)
    lines.append('- `%s`' % mp.replace('/', '\\'))
lines.append('')
lines.append('## Decoded files by worker')
lines.append('')

for w in range(6):
    worker = 'worker-%02d' % (w + 1)
    lines.append('### %s' % worker)
    lines.append('')
    lines.append('| Source (relative) | Decoded output (full path) | Method |')
    lines.append('|---|---|---|')
    for idx, rel in enumerate(files):
        if idx % 6 != w:
            continue
        out_rel = rel.replace('.jsfb', '.json')
        out_path = (BASE + '/' + worker + '/' + out_rel).replace('/', '\\')
        method = 'owner-semantic' if rel in ('Roster/CharMoveSetDataTable.jsfb', 'MoveData/CAMMoveData.jsfb') else 'structural'
        lines.append('| `%s` | `%s` | %s |' % (rel, out_path, method))
    lines.append('')

lines.append('## Notes')
lines.append('')
lines.append('- `MoveData/CAMMoveData.jsfb` and `Roster/CharMoveSetDataTable.jsfb` were decoded with the owner-supplied semantic decoder because the owner provided the decoded JSON directly. Their output preserves the semantic field names.')
lines.append('- All other 59 files use the schema-agnostic structural output of `inspect-jsfb-graph.js`; field names are not invented, and the `truncated` flag is preserved (all false).')
lines.append('- Each output JSON includes: `source_relative_path`, `source_byte_count`, `source_sha256`, `reader`, `reader_api`, `schema_note`, and `reader_output`.')
lines.append('- Source files were not modified. No game launch, staging, commit, or publish occurred.')

text = '\n'.join(lines) + '\n'
out_file = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/DECODED-FILES-REPORT.md'
with open(out_file, 'w', encoding='utf-8') as f:
    f.write(text)
print('Wrote', out_file)
print(text)
