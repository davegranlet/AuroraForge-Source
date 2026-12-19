import os, json

base = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Particle/Superstar'
files = sorted([f for f in os.listdir(base) if f.endswith('.jsfb')])
print('Total files:', len(files))

results = []
for i, f in enumerate(files):
    p = os.path.join(base, f)
    out_file = 'C:/nt100-codebasemain/tmp_ss_out.json'
    err_file = 'C:/nt100-codebasemain/tmp_ss_err.txt'
    cmd = 'node C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js ' + p.replace(chr(92), '/') + ' > ' + out_file + ' 2> ' + err_file
    os.system(cmd)
    try:
        data = open(out_file, encoding='utf-16').read()
        lines = data.splitlines()
        for j in range(len(lines), 0, -1):
            try:
                d = json.loads('\n'.join(lines[:j]))
                break
            except:
                pass
        strings = set()
        for t in d.get('tables', []):
            for field in t.get('fields', []):
                r = field.get('ref', {})
                if isinstance(r, dict):
                    if r.get('kind') == 'string' and r.get('value'):
                        strings.add(r['value'])
                    if isinstance(r.get('strings'), list):
                        for s in r['strings']:
                            strings.add(s)
        if strings:
            results.append((f, strings))
    except Exception as e:
        pass
    if i % 50 == 0:
        print('Processed', i, 'of', len(files))

print('Files with strings:', len(results))
for f, strs in results:
    print('  ' + f + ': ' + str(strs))

# Save results
with open('C:/nt100-codebasemain/superstar_strings.txt', 'w', encoding='utf-8') as out:
    out.write('Files with strings: ' + str(len(results)) + '\n')
    for f, strs in results:
        out.write('  ' + f + ': ' + str(strs) + '\n')
print('Done')