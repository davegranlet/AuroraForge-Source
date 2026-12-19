import os, json, sys

SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
WORK = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
LIST = r'C:\nt100-codebasemain\forge_jsfb_list.txt'
SLOW_BYTES = 200 * 1024  # ~5 minutes observed threshold
PARTS = 10

def main():
    os.makedirs(os.path.join(WORK, 'assignments'), exist_ok=True)
    with open(LIST, 'rb') as lf:
        head = lf.read(2)
    enc = 'utf-16' if head in (b'\xff\xfe', b'\xfe\xff') else 'utf-8'
    raw = open(LIST, encoding=enc, errors='replace').read().splitlines()
    rels = []
    for line in raw:
        line = line.strip()
        if not line or not line.lower().endswith('.jsfb'):
            continue
        # dir output may include a "File Not Found" line
        if not os.path.exists(line):
            continue
        rel = os.path.relpath(line, SRC).replace(os.sep, '/')
        try:
            sz = os.path.getsize(line)
        except OSError:
            continue
        rels.append({'rel': rel, 'size': sz})
    # deterministic sort
    rels.sort(key=lambda x: (x['rel'].lower(), x['rel']))
    print('total .jsfb found:', len(rels))
    slow = [x for x in rels if x['size'] > SLOW_BYTES]
    fast = [x for x in rels if x['size'] <= SLOW_BYTES]
    slow.sort(key=lambda x: -x['size'])
    print('slow (>%d KB): %d' % (SLOW_BYTES // 1024, len(slow)))
    print('fast: %d' % len(fast))
    print('total bytes: %.2f GB' % (sum(x['size'] for x in rels) / 1024 / 1024 / 1024))

    with open(os.path.join(WORK, 'slow-files.json'), 'w', encoding='utf-8') as f:
        json.dump(slow, f, indent=2)
    with open(os.path.join(WORK, 'slow-files.txt'), 'w', encoding='utf-8') as f:
        for x in slow:
            f.write('%8.1f KB  %s\n' % (x['size'] / 1024, x['rel']))

    # split fast into PARTS by modulo so big-ish files spread
    buckets = [[] for _ in range(PARTS)]
    for i, x in enumerate(fast):
        buckets[i % PARTS].append(x)
    for p in range(PARTS):
        part = 'part-%02d' % (p + 1)
        with open(os.path.join(WORK, 'assignments', part + '.json'), 'w', encoding='utf-8') as f:
            json.dump(buckets[p], f, indent=2)
        print('%s: %d files' % (part, len(buckets[p])))

    summary = {'total': len(rels), 'slow': len(slow), 'fast': len(fast), 'parts': PARTS, 'slow_threshold_kb': SLOW_BYTES // 1024}
    with open(os.path.join(WORK, 'summary.json'), 'w', encoding='utf-8') as f:
        json.dump(summary, f, indent=2)
    print('summary written')

if __name__ == '__main__':
    main()
