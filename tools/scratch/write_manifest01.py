import os, json, hashlib

src = 'D:/WWE2k26-resources/zipd/TRIBUTE 26 v1.7.0-base/TRIBUTE 26/BakeMe'
out_dir = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs/worker-01'

files = json.load(open('C:/nt100-codebasemain/sorted_jsfb_list.json'))
worker_index = 0
assigned = [(i, f) for i, f in enumerate(files) if i % 6 == worker_index]

manifest = {
    'worker_index': worker_index,
    'worker_name': 'worker-01',
    'total_source_files': len(files),
    'assigned_count': len(assigned),
    'succeeded': 0,
    'truncated': 0,
    'failed': 0,
    'history_search_result': '3,721 files scanned, zero read errors, zero hits',
    'limitations': 'Schema-agnostic structural decoding only. Field names not invented. Truncated flag preserved from reader. This is not complete semantic decompilation.',
    'files': []
}

for idx, (global_idx, rel_path) in enumerate(assigned):
    src_path = os.path.join(src, rel_path.replace('/', os.sep))
    out_rel = rel_path.replace('.jsfb', '.json')
    out_path = os.path.join(out_dir, out_rel.replace('/', os.sep))

    try:
        with open(src_path, 'rb') as f:
            src_data = f.read()
        src_size = len(src_data)
        src_sha256 = hashlib.sha256(src_data).hexdigest().upper()
    except Exception as e:
        manifest['files'].append({'source_path': rel_path, 'status': 'error', 'error': 'source read fail: ' + str(e)})
        manifest['failed'] += 1
        continue

    if not os.path.exists(out_path):
        manifest['files'].append({'source_path': rel_path, 'status': 'error', 'error': 'output missing', 'size': src_size, 'sha256': src_sha256})
        manifest['failed'] += 1
        continue

    try:
        rep = json.load(open(out_path, encoding='utf-8'))
        ro = rep.get('reader_output', {})
        truncated = ro.get('truncated', False)
        table_count = ro.get('tableCount', 0)
        identifier = ro.get('identifier', '')
        status = 'truncated' if truncated else 'complete'
        if truncated:
            manifest['truncated'] += 1
        else:
            manifest['succeeded'] += 1
        manifest['files'].append({
            'source_path': rel_path,
            'output_path': out_rel.replace('\\', '/'),
            'status': status,
            'size': src_size,
            'sha256': src_sha256,
            'table_count': table_count,
            'identifier': identifier,
            'truncated': truncated
        })
    except Exception as e:
        manifest['files'].append({'source_path': rel_path, 'status': 'error', 'error': 'output parse fail: ' + str(e), 'size': src_size, 'sha256': src_sha256})
        manifest['failed'] += 1

manifest_path = os.path.join(out_dir, 'manifest-worker-01.json')
with open(manifest_path, 'w', encoding='utf-8') as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)

print('Manifest:', manifest_path)
print('Assigned:', manifest['assigned_count'])
print('Succeeded:', manifest['succeeded'])
print('Truncated:', manifest['truncated'])
print('Failed:', manifest['failed'])
for row in manifest['files']:
    print('  ' + row['status'].ljust(10) + ' tables=' + str(row.get('table_count', '?')).ljust(6) + ' ' + row['source_path'])
