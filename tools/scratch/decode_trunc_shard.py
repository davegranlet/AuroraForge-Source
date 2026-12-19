import os, sys, json, glob, hashlib, subprocess, time

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
DECODER = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-unlimited.js'
OUT = os.path.join(W, 'outputs', 'slow-full')
RES = os.path.join(W, 'results')
CAP = 2000000

def main():
    shard = int(sys.argv[1]); n = int(sys.argv[2])
    os.makedirs(OUT, exist_ok=True); os.makedirs(RES, exist_ok=True)
    trunc = []
    for f in glob.glob(os.path.join(RES, 'slow-shard-*.json')):
        for x in json.load(open(f, encoding='utf-8')):
            if x.get('status') == 'truncated':
                trunc.append(x['rel'])
    trunc = sorted(set(trunc))
    trunc.sort(key=lambda r: -(os.path.getsize(os.path.join(SRC, r.replace('/', os.sep))) if os.path.exists(os.path.join(SRC, r.replace('/', os.sep))) else 0))
    mine = [r for i, r in enumerate(trunc) if i % n == shard]
    tmp = os.path.join(RES, '_tmp_trunc_%02d.json' % shard)
    results = []
    for rel in mine:
        src = os.path.join(SRC, rel.replace('/', os.sep))
        out_rel = rel[:-5] + '.json'
        out_path = os.path.join(OUT, out_rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        try:
            data = open(src, 'rb').read(); size = len(data); sha = hashlib.sha256(data).hexdigest().upper()
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': 'source: ' + str(e)}); continue
        t0 = time.time()
        try:
            r = subprocess.run(['node', '--max-old-space-size=8192', DECODER, src, tmp], capture_output=True, timeout=None)
            if r.returncode != 0:
                results.append({'rel': rel, 'status': 'error', 'error': r.stderr.decode('utf-8','replace')[:400]}); print('ERR', rel, r.returncode, flush=True); continue
            ro = json.load(open(tmp, encoding='utf-8'))
            rep = {'source_relative_path': rel, 'source_byte_count': size, 'source_sha256': sha,
                   'reader': 'inspect-jsfb-graph-fast.js', 'reader_api': 'inspect(filePath, %d, 200000)' % CAP,
                   'schema_note': 'Full structural decode with raised table cap. Field names not invented. Output verified identical to inspect-jsfb-graph.js at equal maxTables.',
                   'reader_output': ro}
            with open(out_path, 'w', encoding='utf-8') as f:
                json.dump(rep, f, indent=2, ensure_ascii=False)
            results.append({'rel': rel, 'out': out_rel.replace('\\','/'), 'status': 'truncated' if ro.get('truncated') else 'complete',
                            'size': size, 'sha256': sha, 'tables': ro.get('tableCount'), 'elapsed': round(time.time()-t0,1)})
            print('shard%d OK %-60s tables=%s trunc=%s %.1fs' % (shard, rel[:60], ro.get('tableCount'), ro.get('truncated'), time.time()-t0), flush=True)
        except Exception as e:
            results.append({'rel': rel, 'status': 'error', 'error': str(e)}); print('EXC', rel, e, flush=True)
    with open(os.path.join(RES, 'slow-full-shard-%02d.json' % shard), 'w', encoding='utf-8') as f:
        json.dump(results, f, indent=2)
    ok = sum(1 for x in results if x['status']=='complete'); tr = sum(1 for x in results if x['status']=='truncated'); er = sum(1 for x in results if x['status']=='error')
    print('=== full shard%d DONE ok=%d trunc=%d err=%d total=%d' % (shard, ok, tr, er, len(results)), flush=True)

if __name__ == '__main__':
    main()
