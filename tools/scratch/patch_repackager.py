import io

p = r'cak-foundry\electron\archive-repackager.js'
s = io.open(p, encoding='utf-8').read()
orig = s

s = s.replace('function scanBakeFolder(sourceRoot) {', 'function scanBakeFolder(sourceRoot, options = {}) {')
s = s.replace('  if (!suppliedTextureDatabase) {', '  if (!suppliedTextureDatabase && options.omitTextureDatabase !== true) {')
s = s.replace(
    '  const scan = prepareScanPayloads(scanBakeFolder(sourceRoot), options), output = path.resolve(outputPath);',
    '  const scan = prepareScanPayloads(scanBakeFolder(sourceRoot, options), options), output = path.resolve(outputPath);')

if s == orig:
    print('NO CHANGE')
else:
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
    print('patched')
