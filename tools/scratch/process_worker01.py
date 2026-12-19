import os, json, hashlib, subprocess

src = 'D:/WWE2k26-resources/zipd/TRIBUTE 26 v1.7.0-base/TRIBUTE 26/BakeMe'
out_dir = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs/worker-01'
os.makedirs(out_dir, exist_ok=True)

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
    'limitations': 'Schema-agnostic structural decoding only. Field names not invented. Truncated flag preserved from reader.',
    'files': []
}

for idx, (global_idx, rel_path) in enumerate(assigned):
    src_path = os.path.join(src, rel_path.replace('/', os.sep))
    out_rel = rel_path.replace('.jsfb', '.json')
    out_path = os.path.join(out_dir, out_rel.replace('/', os.sep))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    
    # Compute source hash and size
    try:
        with open(src_path, 'rb') as f:
            src_data = f.read()
        src_size = len(src_data)
        src_sha256 = hashlib.sha256(src_data).hexdigest().upper()
    except Exception as e:
        manifest['files'].append({
            'source_path': rel_path,
            'status': 'error',
            'error': 'Cannot read source: ' + str(e),
            'size': None,
            'sha256': None,
            'table_count': None
        })
        manifest['failed'] += 1
        continue
    
    tmp_out = 'C:/nt100-codebasemain/tmp_inspect_out.json'
    tmp_err = 'C:/nt100-codebasemain/tmp_inspect_err.txt'
    
    try:
        result = subprocess.run(
            ['node', 'C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js', src_path, tmp_out, '200000'],
            capture_output=True, timeout=300
        )
        raw = open(tmp_out, encoding='utf-8').read()
        reader_output = json.loads(raw)
        
        truncated = reader_output.get('truncated', False)
        table_count = reader_output.get('tableCount', 0)
        status = 'truncated' if truncated else 'complete'
        
        report = {
            'source_relative_path': rel_path,
            'source_byte_count': src_size,
            'source_sha256': src_sha256,
            'reader': 'inspect-jsfb-graph.js',
            'reader_api': 'inspect(filePath, 200000, 200000)',
            'schema_note': 'Schema-agnostic structural decoding. Field names are not invented. This is structural inspection only, not complete semantic decompilation.',
            'reader_output': reader_output
        }
        
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2, ensure_ascii=False)
        
        if truncated:
            manifest['truncated'] += 1
        else:
            manifest['succeeded'] += 1
        
        manifest['files'].append({
            'source_path': rel_path,
            'output_path': out_rel,
            'status': status,
            'size': src_size,
            'sha256': src_sha256,
            'table_count': table_count,
            'truncated': truncated
        })
        print('OK [' + str(idx) + '] ' + rel_path + ' -> ' + status + ' (tables=' + str(table_count) + ')')
    except Exception as e:
        manifest['files'].append({
            'source_path': rel_path,
            'status': 'error',
            'error': str(e),
            'size': src_size,
            'sha256': src_sha256,
            'table_count': None
        })
        manifest['failed'] += 1
        print('ERROR [' + str(idx) + '] ' + rel_path + ': ' + str(e))

# Write manifest
manifest_path = os.path.join(out_dir, 'manifest-worker-01.json')
with open(manifest_path, 'w', encoding='utf-8') as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)

print()
print('Manifest written to:', manifest_path)
print('Succeeded:', manifest['succeeded'])
print('Truncated:', manifest['truncated'])
print('Failed:', manifest['failed'])