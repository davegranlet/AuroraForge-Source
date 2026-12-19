'use strict';

// Aurora Forge - fail-closed runtime signature survey.
//
// A runtime plug-in may only enable itself when every anchor it depends on is
// proven present in the exact executable in front of it. This tool is the gate:
// it hashes the image, matches it against the recorded builds, and verifies each
// capability's anchors. A capability with a failed anchor is reported BLOCKED
// and must not be enabled; a capability with no recorded anchors is UNRESOLVED.
//
// Anchor kinds:
//   rvaBytes  - exact byte prefix at a file-independent RVA
//   string    - ASCII string with an expected occurrence count
//
// CLI:
//   node runtime-signature-survey.js <game.exe> [manifest.json] [--json]
//   node runtime-signature-survey.js --selftest

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA = 'aurora-forge/runtime-signatures/v1';
const SURVEY_SCHEMA = 'aurora-forge/runtime-signature-survey/v1';
const DEFAULT_MANIFEST = path.join(__dirname, 'runtime-signatures', 'wwe2k26.json');
const CHUNK = 8 * 1024 * 1024;
const OVERLAP = 256;

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(CHUNK);
  try {
    let read = 0;
    do {
      read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (read) hash.update(buffer.subarray(0, read));
    } while (read);
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function readSections(file) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(0x1000);
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.subarray(0, 2).toString('latin1') !== 'MZ') throw new Error('not a PE image: missing MZ header');
  const pe = head.readUInt32LE(0x3c);
  if (head.subarray(pe, pe + 4).toString('latin1') !== 'PE\0\0') throw new Error('not a PE image: missing PE signature');
  const count = head.readUInt16LE(pe + 6);
  const optionalSize = head.readUInt16LE(pe + 20);
  const magic = head.readUInt16LE(pe + 24);
  let at = pe + 24 + optionalSize;
  const sections = [];
  for (let index = 0; index < count; index += 1) {
    sections.push({
      name: head.toString('latin1', at, at + 8).replace(/\0+$/, ''),
      virtualSize: head.readUInt32LE(at + 8),
      virtualAddress: head.readUInt32LE(at + 12),
      rawSize: head.readUInt32LE(at + 16),
      rawPointer: head.readUInt32LE(at + 20)
    });
    at += 40;
  }
  return { sections, pe32Plus: magic === 0x20b };
}

function toFileOffset(sections, rva) {
  for (const section of sections) {
    const span = Math.max(section.virtualSize, section.rawSize);
    if (rva >= section.virtualAddress && rva < section.virtualAddress + span) {
      return section.rawPointer + (rva - section.virtualAddress);
    }
  }
  return null;
}

function readAt(file, offset, length) {
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const read = fs.readSync(fd, buffer, 0, length, offset);
    return buffer.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

function countStringOccurrences(file, value, size) {
  const needle = Buffer.from(value, 'latin1');
  if (!needle.length) return 0;
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(CHUNK + OVERLAP);
  const offsets = [];
  let position = 0;
  let carry = 0;
  try {
    while (position < size) {
      const read = fs.readSync(fd, buffer, carry, CHUNK, position);
      if (read <= 0) break;
      const total = carry + read;
      const window = buffer.subarray(0, total);
      let from = 0;
      for (;;) {
        const index = window.indexOf(needle, from);
        if (index < 0) break;
        offsets.push(position - carry + index);
        from = index + 1;
        if (offsets.length > 10000) return offsets.length;
      }
      carry = Math.min(OVERLAP, total);
      buffer.copyWithin(0, total - carry, total);
      position += read;
    }
  } finally {
    fs.closeSync(fd);
  }
  return offsets.length;
}

function verifyAnchor(file, sections, size, anchor) {
  if (!anchor || typeof anchor !== 'object') return { ok: false, reason: 'anchor is not an object' };
  if (anchor.kind === 'rvaBytes') {
    const rva = Number(anchor.rva);
    if (!Number.isFinite(rva) || rva < 0) return { ok: false, reason: `invalid rva ${anchor.rva}` };
    const expected = Buffer.from(String(anchor.hex || ''), 'hex');
    if (!expected.length) return { ok: false, reason: 'rvaBytes anchor has no hex' };
    const offset = toFileOffset(sections, rva);
    if (offset === null) return { ok: false, reason: `rva 0x${rva.toString(16)} is not inside any section` };
    if (offset + expected.length > size) return { ok: false, reason: `rva 0x${rva.toString(16)} runs past the end of the file` };
    const actual = readAt(file, offset, expected.length);
    if (!actual.equals(expected)) {
      return { ok: false, reason: `rva 0x${rva.toString(16)} holds ${actual.toString('hex').toUpperCase()}, expected ${expected.toString('hex').toUpperCase()}`, actual: actual.toString('hex').toUpperCase() };
    }
    return { ok: true, rva, offset, va: anchor.imageBase ? `0x${(BigInt(anchor.imageBase) + BigInt(rva)).toString(16)}` : null };
  }
  if (anchor.kind === 'string') {
    const value = String(anchor.value || '');
    if (!value) return { ok: false, reason: 'string anchor has no value' };
    const occurrences = countStringOccurrences(file, value, size);
    const expected = Number.isInteger(anchor.expectOccurrences) ? anchor.expectOccurrences : 1;
    if (occurrences !== expected) return { ok: false, reason: `string ${JSON.stringify(value)} occurs ${occurrences} times, expected ${expected}`, occurrences };
    return { ok: true, occurrences };
  }
  return { ok: false, reason: `unknown anchor kind ${JSON.stringify(anchor.kind)}` };
}

function loadManifest(file) {
  const resolved = path.resolve(String(file || DEFAULT_MANIFEST));
  const manifest = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  const errors = [];
  if (manifest.schema !== SCHEMA) errors.push(`schema is ${JSON.stringify(manifest.schema)}, expected ${JSON.stringify(SCHEMA)}`);
  if (!Array.isArray(manifest.builds) || !manifest.builds.length) errors.push('no builds are recorded');
  if (!Array.isArray(manifest.capabilities) || !manifest.capabilities.length) errors.push('no capabilities are recorded');
  const ids = new Set();
  for (const capability of manifest.capabilities || []) {
    if (!capability.id) errors.push('a capability has no id');
    else if (ids.has(capability.id)) errors.push(`duplicate capability id ${capability.id}`);
    else ids.add(capability.id);
    if (!Array.isArray(capability.anchors)) errors.push(`capability ${capability.id} has no anchors array`);
  }
  if (errors.length) throw new Error(`invalid signature manifest: ${errors.join('; ')}`);
  return { manifest, file: resolved };
}

function survey(exePath, manifestFile) {
  const file = path.resolve(String(exePath || ''));
  const stat = fs.statSync(file);
  if (!stat.isFile()) throw new Error('choose a regular executable file');
  const { manifest, file: manifestPath } = loadManifest(manifestFile);
  const imageBase = manifest.imageBase || null;
  const sha256 = sha256File(file);
  const { sections } = readSections(file);
  const build = (manifest.builds || []).find((entry) => String(entry.sha256).toLowerCase() === sha256);

  const capabilities = (manifest.capabilities || []).map((capability) => {
    const anchors = (capability.anchors || []).map((anchor) => ({
      ...anchor,
      imageBase,
      result: verifyAnchor(file, sections, stat.size, { ...anchor, imageBase })
    }));
    const failed = anchors.filter((anchor) => !anchor.result.ok);
    let status;
    if (!anchors.length) status = 'unresolved';
    else if (failed.length) status = 'blocked';
    else status = 'resolved';
    return {
      id: capability.id,
      title: capability.title || capability.id,
      area: capability.area || 'unspecified',
      status,
      evidence: capability.evidence || null,
      hints: capability.hints || [],
      implementation: capability.implementation || 'none',
      artifacts: capability.artifacts || null,
      patch: capability.patch || null,
      anchorCount: anchors.length,
      failedAnchors: failed.map((anchor) => ({ kind: anchor.kind, label: anchor.label || null, reason: anchor.result.reason })),
      anchors: anchors.map((anchor) => ({
        kind: anchor.kind,
        label: anchor.label || null,
        rva: anchor.rva === undefined ? null : anchor.rva,
        value: anchor.value === undefined ? null : anchor.value,
        expectOccurrences: anchor.expectOccurrences === undefined ? null : anchor.expectOccurrences,
        ok: anchor.result.ok,
        reason: anchor.result.reason || null
      }))
    };
  });

  return {
    schema: SURVEY_SCHEMA,
    file,
    manifest: manifestPath,
    game: manifest.game || null,
    bytes: stat.size,
    sha256,
    build: build ? { name: build.name, verifiedAt: build.verifiedAt || null, known: true } : { name: null, known: false },
    sections: sections.map((section) => section.name),
    summary: {
      capabilityCount: capabilities.length,
      resolved: capabilities.filter((entry) => entry.status === 'resolved').length,
      blocked: capabilities.filter((entry) => entry.status === 'blocked').length,
      unresolved: capabilities.filter((entry) => entry.status === 'unresolved').length
    },
    capabilities,
    verdict: !build ? 'unknown-build' : (capabilities.some((entry) => entry.status === 'blocked') ? 'fail-closed' : 'ok'),
    notes: [
      'A resolved capability only means its anchors are present in this exact image. It does not mean a hook has been written, tested, or is safe to enable.',
      'A blocked capability has at least one anchor that did not match; it must stay disabled.',
      'An unresolved capability has no recorded anchors yet.'
    ]
  };
}

function selftest() {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-signature-'));
  try {
    // Minimal PE32+ image: MZ, PE header at 0x40, one section covering offset 0x200.
    const image = Buffer.alloc(0x400);
    image.write('MZ', 0, 'latin1');
    image.writeUInt32LE(0x40, 0x3c);
    image.write('PE\0\0', 0x40, 'latin1');
    image.writeUInt16LE(0x8664, 0x44);
    image.writeUInt16LE(1, 0x46);
    image.writeUInt16LE(0xf0, 0x54);
    image.writeUInt16LE(0x20b, 0x58);
    const sectionAt = 0x40 + 24 + 0xf0;
    image.write('.text', sectionAt, 'latin1');
    image.writeUInt32LE(0x200, sectionAt + 8);
    image.writeUInt32LE(0x1000, sectionAt + 12);
    image.writeUInt32LE(0x200, sectionAt + 16);
    image.writeUInt32LE(0x200, sectionAt + 20);
    image.write('ANCHOR-OK', 0x220, 'latin1');
    const exe = path.join(dir, 'fake.exe');
    fs.writeFileSync(exe, image);

    const manifest = {
      schema: SCHEMA,
      game: 'selftest',
      imageBase: '0x140000000',
      builds: [{ name: 'selftest', sha256: crypto.createHash('sha256').update(image).digest('hex') }],
      capabilities: [
        { id: 'good-bytes', area: 'test', anchors: [{ kind: 'rvaBytes', rva: '0x1020', hex: Buffer.from('ANCHOR-OK').toString('hex') }] },
        { id: 'good-string', area: 'test', anchors: [{ kind: 'string', value: 'ANCHOR-OK', expectOccurrences: 1 }] },
        { id: 'bad-bytes', area: 'test', anchors: [{ kind: 'rvaBytes', rva: '0x1020', hex: '00' }] },
        { id: 'bad-string', area: 'test', anchors: [{ kind: 'string', value: 'NOT-THERE', expectOccurrences: 1 }] },
        { id: 'no-anchors', area: 'test', anchors: [] }
      ]
    };
    const manifestPath = path.join(dir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    const report = survey(exe, manifestPath);
    if (report.sha256 !== manifest.builds[0].sha256) throw new Error('selftest: sha256 mismatch');
    if (!report.build.known) throw new Error('selftest: build should be known');
    if (report.summary.resolved !== 2) throw new Error(`selftest: expected 2 resolved, saw ${report.summary.resolved}`);
    if (report.summary.blocked !== 2) throw new Error(`selftest: expected 2 blocked, saw ${report.summary.blocked}`);
    if (report.summary.unresolved !== 1) throw new Error(`selftest: expected 1 unresolved, saw ${report.summary.unresolved}`);
    if (report.verdict !== 'fail-closed') throw new Error(`selftest: verdict ${report.verdict}`);
    const good = report.capabilities.find((entry) => entry.id === 'good-bytes');
    if (!good || good.anchors[0].ok !== true) throw new Error('selftest: good-bytes anchor failed');

    const unknownBuild = JSON.parse(JSON.stringify(manifest));
    unknownBuild.builds[0].sha256 = '00'.repeat(32);
    const unknownPath = path.join(dir, 'unknown.json');
    fs.writeFileSync(unknownPath, JSON.stringify(unknownBuild));
    if (survey(exe, unknownPath).verdict !== 'unknown-build') throw new Error('selftest: unknown build not detected');

    const broken = JSON.parse(JSON.stringify(manifest));
    broken.schema = 'nope';
    const brokenPath = path.join(dir, 'broken.json');
    fs.writeFileSync(brokenPath, JSON.stringify(broken));
    let threw = false;
    try { loadManifest(brokenPath); } catch (_error) { threw = true; }
    if (!threw) throw new Error('selftest: invalid manifest was accepted');
    console.log('selftest passed');
    return 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) return selftest();
  const positional = args.filter((arg) => !arg.startsWith('--'));
  if (!positional.length) {
    console.error('usage: node runtime-signature-survey.js <game.exe> [manifest.json] [--json]');
    return 2;
  }
  const report = survey(positional[0], positional[1]);
  if (args.includes('--json')) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    console.log(`file: ${report.file}`);
    console.log(`sha256: ${report.sha256}`);
    console.log(`build: ${report.build.known ? report.build.name : 'UNKNOWN build'}`);
    console.log(`verdict: ${report.verdict}   resolved ${report.summary.resolved} / blocked ${report.summary.blocked} / unresolved ${report.summary.unresolved}`);
    for (const capability of report.capabilities) {
      console.log(`  [${capability.status.padEnd(10)}] ${capability.id}${capability.anchors.length ? ` (${capability.anchors.length} anchors)` : ''}`);
      for (const failed of capability.failedAnchors) console.log(`      ${failed.kind}: ${failed.reason}`);
    }
  }
  return report.verdict === 'ok' ? 0 : 1;
}

module.exports = { survey, loadManifest, verifyAnchor, sha256File, readSections, toFileOffset, SCHEMA, SURVEY_SCHEMA, DEFAULT_MANIFEST };

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
