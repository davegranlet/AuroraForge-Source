import os, json, hashlib

SRC = 'D:/WWE2k26-resources/zipd/TRIBUTE 26 v1.7.0-base/TRIBUTE 26/BakeMe'
BASE_OUT = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs'
src_path = os.path.join(SRC, 'MoveData', 'CAMMoveData.jsfb')
user_json = r'C:\Users\dgran\Downloads\CAMMoveData.json'
out_path = os.path.join(BASE_OUT, 'worker-06', 'MoveData', 'CAMMoveData.json')
os.makedirs(os.path.dirname(out_path), exist_ok=True)

with open(src_path, 'rb') as f:
    src_data = f.read()
src_size = len(src_data)
src_sha = hashlib.sha256(src_data).hexdigest().upper()

decoded = json.load(open(user_json, encoding='utf-8'))
report = {
    'source_relative_path': 'MoveData/CAMMoveData.jsfb',
    'source_byte_count': src_size,
    'source_sha256': src_sha,
    'reader': 'owner-supplied semantic decoder (CAMMoveData.json)',
    'reader_api': 'owner-supplied (not inspect-jsfb-graph.js)',
    'schema_note': 'Semantic decode supplied by the owner. Field names are present (not schema-agnostic). The structural reader inspect-jsfb-graph.js was not used for this file because the owner provided the decoded output directly.',
    'reader_output': decoded
}
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(report, f, indent=2, ensure_ascii=False)
print('Wrote', out_path, os.path.getsize(out_path), 'bytes')

# result record
res_dir = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/results'
os.makedirs(res_dir, exist_ok=True)
rec = {
    'worker': 'worker-06', 'source_path': 'MoveData/CAMMoveData.jsfb',
    'output_path': 'MoveData/CAMMoveData.json', 'status': 'complete-owner-decoded',
    'size': src_size, 'sha256': src_sha, 'table_count': None,
    'identifier': '', 'truncated': False, 'elapsed_seconds': None,
    'note': 'Owner-supplied semantic decode; not structural inspect-jsfb-graph output.'
}
with open(os.path.join(res_dir, 'worker-06__MoveData_CAMMoveData.json'), 'w', encoding='utf-8') as f:
    json.dump(rec, f, indent=2)
print('Result record written')
