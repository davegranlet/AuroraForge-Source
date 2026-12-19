import os, json, hashlib

SRC = 'D:/WWE2k26-resources/zipd/TRIBUTE 26 v1.7.0-base/TRIBUTE 26/BakeMe'
BASE_OUT = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs'
res_dir = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/results'
os.makedirs(res_dir, exist_ok=True)

def wrap(worker, rel_path, user_json, note):
    src_path = os.path.join(SRC, rel_path.replace('/', os.sep))
    out_rel = rel_path.replace('.jsfb', '.json')
    out_path = os.path.join(BASE_OUT, worker, out_rel.replace('/', os.sep))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(src_path, 'rb') as f:
        src_data = f.read()
    src_size = len(src_data)
    src_sha = hashlib.sha256(src_data).hexdigest().upper()
    decoded = json.load(open(user_json, encoding='utf-8'))
    report = {
        'source_relative_path': rel_path,
        'source_byte_count': src_size,
        'source_sha256': src_sha,
        'reader': 'owner-supplied semantic decoder',
        'reader_api': 'owner-supplied (not inspect-jsfb-graph.js)',
        'schema_note': note,
        'reader_output': decoded
    }
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
    rec = {
        'worker': worker, 'source_path': rel_path, 'output_path': out_rel.replace('\\', '/'),
        'status': 'complete-owner-decoded', 'size': src_size, 'sha256': src_sha,
        'table_count': None, 'identifier': '', 'truncated': False, 'elapsed_seconds': None,
        'note': 'Owner-supplied semantic decode; not structural inspect-jsfb-graph output.'
    }
    with open(os.path.join(res_dir, worker + '__' + rel_path.replace('/', '_').replace('.jsfb', '') + '.json'), 'w', encoding='utf-8') as f:
        json.dump(rec, f, indent=2)
    print('Wrote', out_path, os.path.getsize(out_path), 'bytes')

wrap('worker-05', 'Roster/CharMoveSetDataTable.jsfb', r'C:\Users\dgran\Downloads\CharMoveSetDataTable.json',
     'Semantic decode supplied by the owner. Field names are present (not schema-agnostic). The structural reader inspect-jsfb-graph.js was superseded by the owner-provided decoded output.')
print('done')
