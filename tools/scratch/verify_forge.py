import os, json, glob

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
OUT = os.path.join(W, 'outputs')

# count decoded outputs
fast_n = 0
for p in range(1, 11):
    d = os.path.join(OUT, 'part-%02d' % p)
    fast_n += sum(1 for r, _, fs in os.walk(d) for f in fs if f.endswith('.json'))
slow_n = sum(1 for r, _, fs in os.walk(os.path.join(OUT, 'slow')) for f in fs if f.endswith('.json'))
print('fast decoded (parts 1-10):', fast_n)
print('slow decoded:', slow_n)
print('total decoded:', fast_n + slow_n)

# aggregate shard results
complete = truncated = errors = excluded = already = 0
trunc_list = []
err_list = []
for f in glob.glob(os.path.join(W, 'results', 'slow-shard-*.json')):
    for x in json.load(open(f, encoding='utf-8')):
        s = x.get('status')
        if s == 'complete':
            complete += 1
        elif s == 'truncated':
            truncated += 1; trunc_list.append((x['rel'], x.get('tables')))
        elif s == 'error':
            errors += 1; err_list.append((x['rel'], x.get('error')))
        elif s == 'excluded':
            excluded += 1
print()
print('slow aggregate: complete=%d truncated=%d error=%d excluded=%d' % (complete, truncated, errors, excluded))
print()
print('TRUNCATED at 200k-table cap (%d):' % len(trunc_list))
for r, t in sorted(trunc_list):
    print('  %s  (tables=%s)' % (r, t))
if err_list:
    print('\nERRORS:')
    for r, e in err_list:
        print('  %s -> %s' % (r, e))
