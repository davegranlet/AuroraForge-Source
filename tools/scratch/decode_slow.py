import os, sys, json, hashlib, subprocess, time

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
WORK = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
FAST = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-fast.js'
SLOW = os.path.join(WORK, 'slow-files.json')
OUT = os.path.join(WORK, 'outputs', 'slow')
RES = os.path.join(WORK, 'results', 'slow.json')
TMP = os.path.join(WORK, 'results', '_tmp_slow.json')

def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.dirname(RES), exist_ok=True)
    files = json.load(open(SLOW, encoding='utf-8'))
    results = []
    t_all = time.time()
    for x in files:
        rel = x['rel']
        if 'HideCtrlData' in rel or rel.replace('\\','/').lower().startswith('hide/'):
            results.append({'rel': rel, 'status': 'excluded', 'reason': 'HideCtrlData standing rule'})
            continue
        src = os.path.join(SRC, rel.replace('/', os.sep))
        out_rel = rel[:-5] + '.json'
        out_path = os.path.join(OUT, out_rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        try:
            data = open(src, 'rb').read()
            size = len(data); sha = hashlib.sha256(data).hexdigest().upper()
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': 'source: ' + str(e)}); continue
        t0 = time.time()
        try:
            r = subprocess.run(['node', FAST, src, TMP, '200000'], capture_output=True, timeout=None)
            if r.returncode != 0:
                results.append({'rel': rel, 'status': 'error', 'error': r.stderr.decode('utf-8','replace')[:300], 'size': size, 'sha256': sha}); continue
            ro = json.load(open(TMP, encoding='utf-8'))
            rep = {
                'source_relative_path': rel,
                'source_byte_count': size,
                'source_sha256': sha,
                'reader': 'inspect-jsfb-graph-fast.js',
                'reader_api': 'inspect(filePath, 200000, 200000)',
                'schema_note': 'Schema-agnostic structural decoding. Field names are not invented. Structural inspection only. Output verified byte-identical to inspect-jsfb-graph.js at equal maxTables.',
                'reader_output': ro
            }
            with open(out_path, 'w', encoding='utf-8') as f:
                json.dump(rep, f, indent=2, ensure_ascii=False)
            results.append({'rel': rel, 'out': out_rel.replace('\\','/'), 'status': 'truncated' if ro.get('truncated') else 'complete',
                            'size': size, 'sha256': sha, 'tables': ro.get('tableCount'), 'identifier': ro.get('identifier',''),
                            'elapsed': round(time.time()-t0, 2)})
            print('OK %-70s tables=%s trunc=%s %.2fs' % (rel[:70], ro.get('tableCount'), ro.get('truncated'), time.time()-t0), flush=True)
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': str(e), 'size': size, 'sha256': sha})
            print('ERR %-70s %s' % (rel[:70], e), flush=True)
    with open(RES, 'w', encoding='utf-8') as f:
        json.dump(results, f, indent=2)
    ok = sum(1 for x in results if x['status']=='complete')
    tr = sum(1 for x in results if x['status']=='truncated')
    er = sum(1 for x in results if x['status']=='error')
    ex = sum(1 for x in results if x['status']=='excluded')
    print('=== SLOW DONE complete=%d truncated=%d error=%d excluded=%d total=%d elapsed=%.1fs' % (ok,tr,er,ex,len(results),time.time()-t_all), flush=True)

if __name__ == '__main__':
    main()
