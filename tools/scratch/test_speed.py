import os, time, subprocess, sys, json

src = 'D:/WWE2k26-resources/zipd/TRIBUTE 26 v1.7.0-base/TRIBUTE 26/BakeMe/Arena/ArenaData.jsfb'
out = 'C:/nt100-codebasemain/tmp_test.json'
err = 'C:/nt100-codebasemain/tmp_test_err.txt'
print('size:', os.path.getsize(src))

# Use subprocess with proper args
start = time.time()
result = subprocess.run(
    ['node', 'C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js', src, out, '200000'],
    capture_output=True, timeout=300
)
elapsed = time.time() - start
print('elapsed:', round(elapsed, 1), 'seconds')
print('returncode:', result.returncode)
print('stdout size:', len(result.stdout))
print('stderr:', result.stderr[:200] if result.stderr else 'none')
# Try utf-16 first, then utf-8
# The tool writes directly to the output file specified as arg 2
# Check if the file was written
if os.path.exists(out):
    with open(out, encoding='utf-8') as f:
        content = f.read()
    print('file written, size:', len(content))
    d = json.loads(content)
    print('identifier:', d['identifier'])
    print('tables:', d['tableCount'])
    print('bytes:', d['bytes'])
else:
    print('file NOT written')