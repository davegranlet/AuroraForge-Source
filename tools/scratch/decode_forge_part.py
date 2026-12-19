import os, sys, json, hashlib, subprocess, time

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
WORK = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
OUT = os.path.join(WORK, 'outputs')
RES = os.path.join(WORK, 'results')
DECODER = r'C:\nt100-codebasemain\decode_jsfb_full.js'

def main():
    part = sys.argv[1]
    assign_path = os.path.join(WORK, 'assignments', part + '.json')
    items = json.load(open(assign_path, encoding='utf-8'))
    os.makedirs(RES, exist_ok=True)
    out_dir = os.path.join(OUT, part)
    os.makedirs(out_dir, exist_ok=True)
    tmp = os.path.join(RES, '_tmp_' + part + '.json')
    results = []
    for it in items:
        rel = it['rel']
        src_path = os.path.join(SRC, rel.replace('/', os.sep))
        out_rel = rel[:-5] + '.json' if rel.lower().endswith('.jsfb') else rel + '.json'
        out_path = os.path.join(out_dir, out_rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        try:
            with open(src_path, 'rb') as f:
                data = f.read()
            size = len(data)
            sha = hashlib.sha256(data).hexdigest().upper()
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': 'source: ' + str(e)})
            continue
        t0 = time.time()
        try:
            r = subprocess.run(['node', DECODER, src_path, tmp, '200000', '200000'], capture_output=True, timeout=None)
            if r.returncode != 0:
                results.append({'rel': rel, 'status': 'error', 'error': r.stderr.decode('utf-8','replace')[:400], 'size': size, 'sha256': sha})
                continue
            ro = json.load(open(tmp, encoding='utf-8'))
            report = {
                'source_relative_path': rel,
                'source_byte_count': size,
                'source_sha256': sha,
                'reader': 'inspect-jsfb-graph.js',
                'reader_api': 'inspect(filePath, 200000, 200000)',
                'schema_note': 'Schema-agnostic structural decoding. Field names are not invented. Structural inspection only, not complete semantic decompilation.',
                'reader_output': ro
            }
            with open(out_path, 'w', encoding='utf-8') as f:
                json.dump(report, f, indent=2, ensure_ascii=False)
            results.append({'rel': rel, 'out': out_rel.replace('\\','/'), 'status': 'truncated' if ro.get('truncated') else 'complete',
                            'size': size, 'sha256': sha, 'tables': ro.get('tableCount'), 'identifier': ro.get('identifier',''),
                            'elapsed': round(time.time()-t0,1)})
            print('%s OK %s tables=%s %ss' % (part, rel, ro.get('tableCount'), round(time.time()-t0,1)), flush=True)
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': str(e), 'size': size, 'sha256': sha})
            print('%s ERR %s %s' % (part, rel, e), flush=True)
    with open(os.path.join(RES, part + '.json'), 'w', encoding='utf-8') as f:
        json.dump(results, f, indent=2)
    ok = sum(1 for x in results if x['status'] == 'complete')
    tr = sum(1 for x in results if x['status'] == 'truncated')
    er = sum(1 for x in results if x['status'] == 'error')
    print('=== %s DONE ok=%d trunc=%d err=%d total=%d' % (part, ok, tr, er, len(results)), flush=True)

if __name__ == '__main__':
    main()
