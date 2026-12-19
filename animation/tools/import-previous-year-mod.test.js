'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { classifyTree, importTree, importAny, importBatch, discoverCaks, unpackCak, classOf } = require('./import-previous-year-mod');

function fixtureTree(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-import-src-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel, bytes) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.alloc(bytes, 7));
  };
  write('Characters/model_a.mcd', 1024);
  write('Characters/model_a.mtls', 256);
  write('Characters/attire_a.dds', 4096);
  write('Entrances/EntranceListData.jsfb', 512);
  write('Entrances/phase_100.clips', 2048);
  write('Entrances/phase_100.adefs', 128);
  write('Audio/custom.wem', 64);
  return root;
}

test('classes are assigned by extension', () => {
  assert.equal(classOf('a/b/c.clips').id, 'motion');
  assert.equal(classOf('x.dds').id, 'texture');
  assert.equal(classOf('x.JSFB').id, 'table', 'case-insensitive');
  assert.equal(classOf('x.unknown').id, 'other');
});

test('motion is refused by default and carried only when asked', () => {
  const t = { after: () => {} };
  const root = fixtureTree(t);
  try {
    const plan = classifyTree(root);
    assert.equal(plan.files.length, 7);
    assert.equal(plan.refused, 2, 'the clips and adefs files');
    assert.ok(plan.files.filter((f) => f.class === 'motion').every((f) => !f.carry));
    assert.match(plan.files.find((f) => f.class === 'motion').reason, /decoder/i);

    const forced = classifyTree(root, { allowMotion: true });
    assert.equal(forced.refused, 0);
    assert.equal(forced.carried, 7);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('carried classes are reported with counts and sizes', () => {
  const root = fixtureTree({ after: () => {} });
  try {
    const plan = classifyTree(root);
    assert.equal(plan.byClass.texture.count, 1);
    assert.equal(plan.byClass.model.count, 2);
    assert.equal(plan.byClass.motion.refused, 2);
    assert.ok(plan.needsVerification >= 2, 'the table and the audio entry need checking');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('an import produces a 9.9 CAK containing only the carried files', () => {
  const root = fixtureTree({ after: () => {} });
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-import-out-'));
  const out = path.join(outDir, 'imported.cak');
  try {
    const result = importTree(root, out);
    assert.equal(result.plan.carried, 5);
    assert.equal(result.plan.refused, 2);
    assert.ok(fs.existsSync(out));
    assert.equal(result.verified, true, 'buildCak verifies its own output');
    assert.match(result.sha256, /^[0-9A-F]{64}$/);

    const reader = require('../../cak-foundry/electron/cak-reader');
    const session = reader.openArchive(out);
    const names = session.files.map((f) => f.name);
    assert.equal(names.some((n) => /\.clips$/i.test(n)), false, 'refused files are not in the archive');
    assert.equal(names.some((n) => /_textures\.tdb$/i.test(n)), true, 'the baker adds a texture database entry');
    assert.equal(names.length, result.plan.carried + 1, 'carried files plus the synthetic texture database');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('the output cannot be written inside the source tree', () => {
  const root = fixtureTree({ after: () => {} });
  try {
    assert.throws(() => importTree(root, path.join(root, 'nested.cak')), /outside the source folder/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a non-cak output name is refused', () => {
  const root = fixtureTree({ after: () => {} });
  try {
    assert.throws(() => importTree(root, path.join(os.tmpdir(), 'out.zip')), /must end in \.cak/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a file source must be a .cak archive', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-import-guard-'));
  try {
    const file = path.join(dir, 'mod.zip');
    fs.writeFileSync(file, 'x');
    assert.throws(() => importAny(file, path.join(dir, 'out.cak')), /must be a \.cak/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing FTribTool is reported clearly, not as a decode failure', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-import-tool-'));
  try {
    assert.throws(
      () => unpackCak(path.join(dir, 'x.cak'), path.join(dir, 'out'), { ftribPath: path.join(dir, 'nope.exe') }),
      /FTribTool was not found/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the bundled FTribTool is where the importer expects it', () => {
  const tool = path.join('C:/nt100-codebasemain/umbrella-app', 'app', 'tools', 'cak-v93', 'FTribTool.exe');
  assert.equal(fs.existsSync(tool), true, 'the shipped unpacker must stay in the app tools folder');
});

test('discovery finds .cak files, honours --recursive, and ignores the rest', () => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-batch-disc-'));
  try {
    fs.writeFileSync(path.join(root, 'one.cak'), 'a');
    fs.writeFileSync(path.join(root, 'notes.txt'), 'x');
    fs.mkdirSync(path.join(root, 'nested'));
    fs.writeFileSync(path.join(root, 'nested', 'two.cak'), 'b');
    assert.deepEqual(discoverCaks(root).map((p) => path.basename(p)), ['one.cak']);
    assert.deepEqual(discoverCaks(root, { recursive: true }).map((p) => path.basename(p)).sort(), ['one.cak', 'two.cak']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a batch keeps going after one archive fails', () => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-batch-src-'));
  const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-batch-out-'));
  try {
    for (const name of ['good.cak', 'bad.cak', 'also-good.cak']) fs.writeFileSync(path.join(root, name), 'x');
    const imported = [];
    const report = importBatch(root, out, {
      importer: (cak, target) => {
        if (path.basename(cak) === 'bad.cak') throw new Error('catalog failed');
        imported.push(path.basename(cak));
        return { bytes: 100, sha256: 'A'.repeat(64), plan: { carried: 3, refused: 1 }, verified: true, warnings: [] };
      }
    });
    assert.equal(report.total, 3);
    assert.equal(report.imported, 2);
    assert.equal(report.failed, 1);
    assert.deepEqual(imported, ['also-good.cak', 'good.cak'], 'the failure does not stop the rest');
    assert.match(report.results.find((r) => r.status === 'failed').error, /catalog failed/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('an existing output is skipped unless forced', () => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-batch-keep-'));
  const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-batch-keep-out-'));
  try {
    fs.writeFileSync(path.join(root, 'mod.cak'), 'x');
    fs.writeFileSync(path.join(out, 'mod.cak'), 'already here');
    const run = (opts) => importBatch(root, out, {
      importer: () => ({ bytes: 1, sha256: 'B'.repeat(64), plan: { carried: 1, refused: 0 }, verified: true }),
      ...opts
    });
    const first = run({});
    assert.equal(first.skipped, 1);
    assert.equal(first.imported, 0);
    assert.equal(fs.readFileSync(path.join(out, 'mod.cak'), 'utf8'), 'already here', 'the existing output is untouched');
    const forced = run({ force: true });
    assert.equal(forced.imported, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});
