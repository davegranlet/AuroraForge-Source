import io

p = r'animation\tools\adefs-file.js'
s = io.open(p, encoding='utf-8').read()

anchor = "function inspect(file,options = {}) {"
fallback = """// Stock 2K26 ADefs can carry a single argument of type 6 at a 4-byte width.
// The strict grammar rejects it, so fall back once and record that the file
// needed the wider type-6 reading. This is read-only: nothing is rewritten.
function parseAny(payload, options = {}) {
  if (options.type6Width4 === true) return { parsed: parsePayload(payload, { type6Width4: true }), type6Width4: true };
  try { return { parsed: parsePayload(payload), type6Width4: false }; }
  catch (error) {
    if (!/Unsupported argument type 6\\b/.test(String(error && error.message))) throw error;
    return { parsed: parsePayload(payload, { type6Width4: true }), type6Width4: true };
  }
}
function inspect(file,options = {}) {"""

if anchor not in s:
    print('ANCHOR NOT FOUND')
else:
    s = s.replace(anchor, fallback)
    old = "const raw = fs.readFileSync(file), decoded = decode(raw,options), parsed = parsePayload(decoded.payload);"
    new = "const raw = fs.readFileSync(file), decoded = decode(raw,options);\n  const parsedAny = parseAny(decoded.payload, options), parsed = parsedAny.parsed;"
    if old not in s:
        print('INSPECT BODY NOT FOUND')
    else:
        s = s.replace(old, new)
        s = s.replace("return {file:path.resolve(file),codec:decoded.codec,", "return {file:path.resolve(file),codec:decoded.codec,type6Width4:parsedAny.type6Width4,")
        s = s.replace("module.exports = {header,decode,encode,inspect,", "module.exports = {header,decode,encode,inspect,parseAny,")
        io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
        print('patched adefs-file.js')
