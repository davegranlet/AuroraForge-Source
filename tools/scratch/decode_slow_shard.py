import os, sys, json, hashlib, subprocess, time

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
WORK = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
FAST = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-fast.js'
SLOW = os.path.join(WORK, 'slow-files.json')
OUT = os.path.join(WORK, 'outputs', 'slow')
RES = os.path.join(WORK, 'results')

def main():
    shard = int(sys.argv[1]); n = int(sys.argv[2])
    os.makedirs(OUT, exist_ok=True); os.makedirs(RES, exist_ok=True)
    files = json.load(open(SLOW, encoding='utf-8'))
    # largest first, round-robin so the big ones spread across shards
    files.sort(key=lambda x: -x['size'])
    mine = [x for i, x in enumerate(files) if i % n == shard]
    tmp = os.path.join(RES, '_tmp_shard_%02d.json' % shard)
    results = []
    t_all = time.time()
    for k, x in enumerate(mine):
        rel = x['rel']
        if 'HideCtrlData' in rel or rel.replace('\\','/').lower().startswith('hide/'):
            results.append({'rel': rel, 'status': 'excluded'}); continue
        src = os.path.join(SRC, rel.replace('/', os.sep))
        out_rel = rel[:-5] + '.json'
        out_path = os.path.join(OUT, out_rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        if os.path.exists(out_path):
            results.append({'rel': rel, 'status': 'complete', 'note': 'already present'}); continue
        try:
            data = open(src, 'rb').read(); size = len(data); sha = hashlib.sha256(data).hexdigest().upper()
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': 'source: ' + str(e)}); continue
        t0 = time.time()
        try:
            r = subprocess.run(['node', FAST, src, tmp, '200000'], capture_output=True, timeout=None)
            if r.returncode != 0:
                results.append({'rel': rel, 'status': 'error', 'error': r.stderr.decode('utf-8','replace')[:300]}); continue
            ro = json.load(open(tmp, encoding='utf-8'))
            rep = {'source_relative_path': rel, 'source_byte_count': size, 'source_sha256': sha,
                   'reader': 'inspect-jsfb-graph-fast.js', 'reader_api': 'inspect(filePath, 200000, 200000)',
                   'schema_note': 'Schema-agnostic structural decoding. Field names not invented. Output verified identical to inspect-jsfb-graph.js at equal maxTables.',
                   'reader_output': ro}
            with open(out_path, 'w', encoding='utf-8') as f:
                json.dump(rep, f, indent=2, ensure_ascii=False)
            results.append({'rel': rel, 'out': out_rel.replace('\\','/'), 'status': 'truncated' if ro.get('truncated') else 'complete',
                            'size': size, 'sha256': sha, 'tables': ro.get('tableCount'), 'elapsed': round(time.time()-t0,2)})
            print('shard%d %d/%d OK %-60s tables=%s %.1fs' % (shard, k+1, len(mine), rel[:60], ro.get('tableCount'), time.time()-t0), flush=True)
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': str(e)})
            print('shard%d ERR %s %s' % (shard, rel, e), flush=True)
    with open(os.path.join(RES, 'slow-shard-%02d.json' % shard), 'w', encoding='utf-8') as f:
        json.dump(results, f, indent=2)
    ok = sum(1 for x in results if x['status']=='complete'); tr = sum(1 for x in results if x['status']=='truncated'); er = sum(1 for x in results if x['status']=='error')
    print('=== shard%d DONE ok=%d trunc=%d err=%d total=%d %.1fs' % (shard, ok, tr, er, len(results), time.time()-t_all), flush=True)

if __name__ == '__main__':
    main()
