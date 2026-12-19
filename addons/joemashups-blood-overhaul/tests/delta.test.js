'use strict';
// Delta regression test for `joemashups-blood-overhaul`.
//
// This item is a *delta* item, so the test encodes the delta itself: every assertion
// below is a measured fact about the two builds. The PE reader is reused read-only from
// the sibling item (`bloodoverhaul-0-15-0-test`) rather than duplicated.
//
// Inputs come from AURORA_ADDONS_INPUT only; with it unset the suite skips cleanly.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// The PE reader is reused read-only from the directorhub item (same worker, same session)
// rather than duplicated here. A path move breaks this test loudly, which is intended.
const { readPeFacts } = require('../../directorhub-2-0/src/build-delta');

const ROOT = process.env.AURORA_ADDONS_INPUT;
const OLD_DIR = ROOT && path.join(ROOT, 'BloodOverhaul_0.15.0_test', 'BloodOverhaul 0.15.0');
const NEW_DIR = ROOT && path.join(ROOT, "JoeMashups' Blood Overhaul", "JoeMashups' Blood Overhaul");
const P = (dir, rel) => (dir ? path.join(dir, rel) : null);
const OLD_ASI = P(OLD_DIR, path.join('Plugins', 'BloodOverhaul.asi'));
const NEW_ASI = P(NEW_DIR, path.join('Plugins', 'JoeMashupsBlood.asi'));
const OLD_INI = P(OLD_DIR, path.join('Plugins', 'BloodOverhaul.ini'));
const NEW_INI = P(NEW_DIR, path.join('Plugins', 'JoeMashupsBlood.ini'));
const OLD_DDS = P(OLD_DIR, path.join('Plugins', 'BloodOverhaul_gearstains.dds'));
const NEW_DDS = P(NEW_DIR, path.join('Plugins', 'JoeMashupsBlood_gearstains.dds'));
const OLD_CAK = P(OLD_DIR, path.join('mods', 'blood.cak'));
const NEW_CAK = P(NEW_DIR, path.join('mods', 'JoeMashupsBlood.cak'));

const HAVE = !!(ROOT && fs.existsSync(OLD_ASI) && fs.existsSync(NEW_ASI));
const skip = HAVE ? false : 'AURORA_ADDONS_INPUT not set or inputs absent';

const read = (p) => fs.readFileSync(p);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();

// --- pure helpers, tested without external files ---------------------------

function iniKeys(text) {
  const out = new Map();
  let section = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).trim();
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    out.set(`${section}::${line.slice(0, eq).trim()}`, line.slice(eq + 1).trim());
  }
  return out;
}

test('iniKeys ignores comments and tracks sections', () => {
  const keys = iniKeys('; c\n[A]\nk=1\n\n[B]\nj = two\nbad line\n');
  assert.equal(keys.size, 2);
  assert.equal(keys.get('A::k'), '1');
  assert.equal(keys.get('B::j'), 'two');
});

// --- the delta -------------------------------------------------------------

test('the two .asi builds differ by exactly 512 bytes in .text and nothing else', { skip }, () => {
  const factsA = readPeFacts(read(OLD_ASI));
  const factsB = readPeFacts(read(NEW_ASI));
  assert.equal(factsA.bytes, 2092544);
  assert.equal(factsB.bytes, 2093056);
  assert.deepEqual(factsA.sections.map((s) => s.name), factsB.sections.map((s) => s.name));
  const sizes = (f) => Object.fromEntries(f.sections.map((s) => [s.name, s.rawSize]));
  const a = sizes(factsA), b = sizes(factsB);
  assert.equal(b['.text'] - a['.text'], 512);
  for (const name of ['.rdata', '.data', '.pdata', '.tls', '.reloc']) assert.equal(b[name], a[name], name);
  // .tls is the only section whose bytes are untouched
  assert.equal(factsA.sections.find((s) => s.name === '.tls').rawSha256,
    factsB.sections.find((s) => s.name === '.tls').rawSha256);
});

test('the new build adds three imports and removes none', { skip }, () => {
  const a = readPeFacts(read(OLD_ASI));
  const b = readPeFacts(read(NEW_ASI));
  assert.deepEqual(Object.keys(a.imports).sort(), Object.keys(b.imports).sort());
  const flat = (f) => new Set(Object.values(f.imports).flat());
  const fa = flat(a), fb = flat(b);
  const added = [...fb].filter((x) => !fa.has(x)).sort();
  const removed = [...fa].filter((x) => !fb.has(x)).sort();
  assert.deepEqual(added, ['CreateMutexA', 'GetCurrentProcessId', '_stricmp']);
  assert.deepEqual(removed, []);
});

test('no code unit was added: both images have the same 865 .pdata functions', { skip }, () => {
  const count = (file) => {
    // .pdata entries are 12 bytes; count non-empty RUNTIME_FUNCTION records
    const buf = read(file);
    const facts = readPeFacts(buf);
    const sec = facts.sections.find((s) => s.name === '.pdata');
    let n = 0;
    for (let off = 0; off + 12 <= sec.rawSize; off += 12) {
      const at = sec.rawPtr + off;
      const begin = buf.readUInt32LE(at);
      const end = buf.readUInt32LE(at + 4);
      if (begin && end > begin) n += 1;
    }
    return n;
  };
  assert.equal(count(OLD_ASI), 865);
  assert.equal(count(NEW_ASI), 865);
});

test('the anchor table and the known-build constant are unchanged', { skip }, () => {
  const a = read(OLD_ASI), b = read(NEW_ASI);
  // known-build VAs recorded in the sibling anchors file: one occurrence each
  for (const va of [0x04a4db90, 0x0426d310, 0x04d0a6c0, 0x04d0a6d4, 0x04a38590]) {
    const pat = Buffer.alloc(4);
    pat.writeUInt32LE(va);
    assert.equal(a.indexOf(pat) !== -1, true, `VA ${va.toString(16)} absent from 0.15.0`);
    assert.equal(b.indexOf(pat) !== -1, true, `VA ${va.toString(16)} absent from 0.15.1`);
  }
  const stamp = Buffer.alloc(4);
  stamp.writeUInt32LE(0x6ab5b298);
  const count = (buf) => buf.filter((_, i) => buf.subarray(i, i + 4).equals(stamp)).length;
  assert.equal(count(a), 3);
  assert.equal(count(b), 3);
});

test('the new build is the renamed, stem-parameterised build', { skip }, () => {
  const a = read(OLD_ASI), b = read(NEW_ASI);
  const has = (buf, s) => buf.includes(Buffer.from(s, 'latin1'));
  // 0.15.1 derives its file names from its own module stem
  for (const pattern of ['%s.ini', '%s.log', '%s_dx.log', '%s_gearstains.dds', '%s_shaders']) {
    assert.equal(has(a, pattern), false, `${pattern} should not exist in 0.15.0`);
    assert.equal(has(b, pattern), true, `${pattern} missing from 0.15.1`);
  }
  assert.equal(has(a, '0.15.0'), true);
  assert.equal(has(b, '0.15.0'), false);
  assert.equal(has(b, '0.15.1'), true);
  assert.equal(has(a, 'DX module 0.11'), true);
  assert.equal(has(b, 'DX module 0.12'), true);
  assert.equal(has(b, 'CreateMutexA'), true);
});

test('the INI surface is identical: same keys, same values', { skip }, () => {
  const a = read(OLD_INI), b = read(NEW_INI);
  assert.equal(a.length, 7912);
  assert.equal(b.length, 8089);
  const ka = iniKeys(a.toString('utf8'));
  const kb = iniKeys(b.toString('utf8'));
  assert.equal(ka.size, 99);
  assert.deepEqual([...kb.keys()].sort(), [...ka.keys()].sort());
  for (const [k, v] of ka) assert.equal(kb.get(k), v, `value changed for ${k}`);
  // the 177-byte growth is comment-only
  const commentBytes = (buf) => buf.toString('utf8').split(/\r?\n/).filter((l) => l.trim().startsWith(';'))
    .reduce((n, l) => n + Buffer.byteLength(l, 'utf8') + 1, 0);
  assert.ok(commentBytes(b) > commentBytes(a), 'comments grew');
});

test('the content pack is byte-identical in both releases', { skip }, () => {
  const ca = sha(read(OLD_CAK)), cb = sha(read(NEW_CAK));
  assert.equal(ca, cb);
  assert.equal(ca, '098B4C14392E7B001CA4AA9B5CA79E397CA808E49660E75FBFDD2507D146C969');
  const da = sha(read(OLD_DDS)), db = sha(read(NEW_DDS));
  assert.equal(da, db);
  assert.equal(da, '9CBA2A3FCE1DEDDAB36E2DD78A755F086EA82240D7815ADE866792CFA8FF5099');
  assert.equal(fs.statSync(OLD_CAK).size, 517576);
  assert.equal(fs.statSync(OLD_DDS).size, 22369768);
});
