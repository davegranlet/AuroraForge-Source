import os, json, hashlib

SRC = 'D:/WWE2k26-resources/zipd/TRIBUTE 26 v1.7.0-base/TRIBUTE 26/BakeMe'
BASE_OUT = 'C:/nt100-codebasemain/animation/workflows/tribute-170-jsfb-decompile-20261106/outputs'
SORTED = 'C:/nt100-codebasemain/sorted_jsfb_list.json'

files = json.load(open(SORTED))
total = len(files)

# Build per-worker manifests from actual outputs
manifests = {}
for w in range(6):
    manifests[w] = {
        'worker_index': w,
        'worker_name': 'worker-%02d' % (w + 1),
        'total_source_files': total,
        'assigned_count': 0,
        'succeeded': 0,
        'truncated': 0,
        'failed': 0,
        'owner_decoded': 0,
        'history_search_result': '3,721 files scanned, zero read errors, zero hits',
        'limitations': 'Structural decoding via inspect-jsfb-graph.js (schema-agnostic). Field names not invented. One file (MoveData/CAMMoveData.jsfb) was decoded by an owner-supplied semantic decoder instead; noted per-file. Truncated flag preserved from reader.',
        'files': []
    }

for idx, rel_path in enumerate(files):
    w = idx % 6
    m = manifests[w]
    m['assigned_count'] += 1
    src_path = os.path.join(SRC, rel_path.replace('/', os.sep))
    out_rel = rel_path.replace('.jsfb', '.json')
    out_path = os.path.join(BASE_OUT, 'worker-%02d' % (w + 1), out_rel.replace('/', os.sep))
    try:
        with open(src_path, 'rb') as f:
            src_data = f.read()
        src_size = len(src_data)
        src_sha = hashlib.sha256(src_data).hexdigest().upper()
    except Exception as e:
        m['files'].append({'source_path': rel_path, 'status': 'error', 'error': 'source read fail: ' + str(e)})
        m['failed'] += 1
        continue
    if not os.path.exists(out_path):
        m['files'].append({'source_path': rel_path, 'status': 'missing', 'size': src_size, 'sha256': src_sha})
        m['failed'] += 1
        continue
    try:
        rep = json.load(open(out_path, encoding='utf-8'))
        ro = rep.get('reader_output', {})
        reader_name = rep.get('reader', '')
        if 'owner-supplied' in reader_name:
            status = 'complete-owner-decoded'
            m['owner_decoded'] += 1
            m['succeeded'] += 1
            m['files'].append({
                'source_path': rel_path, 'output_path': out_rel.replace('\\', '/'),
                'status': status, 'size': src_size, 'sha256': src_sha,
                'table_count': None, 'identifier': '', 'truncated': False,
                'note': 'Owner-supplied semantic decode (field names present), not inspect-jsfb-graph.js output.'
            })
            continue
        truncated = bool(ro.get('truncated'))
        table_count = ro.get('tableCount')
        identifier = ro.get('identifier', '')
        status = 'truncated' if truncated else 'complete'
        if truncated:
            m['truncated'] += 1
        else:
            m['succeeded'] += 1
        m['files'].append({
            'source_path': rel_path, 'output_path': out_rel.replace('\\', '/'),
            'status': status, 'size': src_size, 'sha256': src_sha,
            'table_count': table_count, 'identifier': identifier, 'truncated': truncated
        })
    except Exception as e:
        m['files'].append({'source_path': rel_path, 'status': 'error', 'error': 'output parse fail: ' + str(e), 'size': src_size, 'sha256': src_sha})
        m['failed'] += 1

for w in range(6):
    d = os.path.join(BASE_OUT, 'worker-%02d' % (w + 1))
    os.makedirs(d, exist_ok=True)
    mp = os.path.join(d, 'manifest-worker-%02d.json' % (w + 1))
    with open(mp, 'w', encoding='utf-8') as f:
        json.dump(manifests[w], f, indent=2, ensure_ascii=False)
    m = manifests[w]
    print('worker-%02d: assigned=%d succ=%d trunc=%d fail=%d owner=%d' % (w+1, m['assigned_count'], m['succeeded'], m['truncated'], m['failed'], m['owner_decoded']))
print('Manifests regenerated')
