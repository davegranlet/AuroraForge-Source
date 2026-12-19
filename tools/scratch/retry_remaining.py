import os
import sys
import json
import hashlib
import subprocess
import time

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
DECODER = r'C:\nt100-codebasemain\animation\tools\inspect-jsfb-graph-unlimited.js'
OUT = os.path.join(W, 'outputs', 'slow-full')
RES = os.path.join(W, 'results')
TARGETS = os.path.join(RES, 'retry-targets-remaining.json')


def main():
    idx = int(sys.argv[1])
    targets = json.load(open(TARGETS, encoding='utf-8'))
    if idx >= len(targets):
        print('index out of range', idx, len(targets))
        return
    rel = targets[idx]
    src = os.path.join(SRC, rel.replace('/', os.sep))
    out_rel = rel[:-5] + '.json'
    out_path = os.path.join(OUT, out_rel.replace('/', os.sep))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    if os.path.exists(out_path):
        print('SKIP exists', rel, flush=True)
        return
    data = open(src, 'rb').read()
    size = len(data)
    sha = hashlib.sha256(data).hexdigest().upper()
    del data
    tmp_path = out_path + '.part'
    t0 = time.time()
    r = subprocess.run(['node', '--max-old-space-size=12288', DECODER, src, tmp_path],
                       capture_output=True, timeout=None)
    if r.returncode != 0:
        print('ERR', rel, r.returncode, r.stderr.decode('utf-8', 'replace')[:300], flush=True)
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        sys.exit(1)
    with open(out_path, 'w', encoding='utf-8') as out:
        out.write('{\n')
        out.write('  "source_relative_path": %s,\n' % json.dumps(rel))
        out.write('  "source_byte_count": %d,\n' % size)
        out.write('  "source_sha256": %s,\n' % json.dumps(sha))
        out.write('  "reader": "inspect-jsfb-graph-unlimited.js",\n')
        out.write('  "reader_api": "streamTo (no table cap, no vector-scan cap, streaming JSON)",\n')
        out.write('  "schema_note": "Full structural decode with no cap. Streaming output; identical field schema to inspect-jsfb-graph.js, validated structurally identical at equal caps. Field names not invented.",\n')
        out.write('  "reader_output": ')
        with open(tmp_path, 'r', encoding='utf-8') as f:
            while True:
                chunk = f.read(1 << 22)
                if not chunk:
                    break
                out.write(chunk)
        out.write('}\n')
    os.remove(tmp_path)
    print('OK %-64s %.1fs %.1f MB' % (rel[:64], time.time() - t0,
                                      os.path.getsize(out_path) / 1024 / 1024), flush=True)


if __name__ == '__main__':
    main()
