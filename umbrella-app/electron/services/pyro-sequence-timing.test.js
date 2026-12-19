'use strict';

// Sequence timing editing, proven against the real RingFireworkSmall.jsfb from the v116 extract.
// The container needs its own parser (negative-soffset tables); the test skips cleanly when the
// extract is not present on the machine.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPyroService } = require('./pyro-service');

const EXTRACT_ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const SOURCE = path.join(EXTRACT_ROOT, 'Cutscene/Sequences/RingFireworkSmall.jsfb');
const available = fs.existsSync(SOURCE);

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-seq-timing-'));
  const working = path.join(dir, 'RingFireworkSmall.jsfb');
  fs.copyFileSync(SOURCE, working);
  const service = createPyroService({ isGameRunning: () => false });
  return { dir, working, service };
}

test('a Sequence lists its placements and step tables with the shipped times', { skip: available ? false : 'v116 extract not present' }, () => {
  const { working, service } = harness();
  const inspected = service.inspectSequence({ file: working });
  assert.strictEqual(inspected.placements.length, 4, 'four ring-corner placements');
  assert.strictEqual(inspected.steps.length, 4, 'four step tables');
  for (const step of inspected.steps) {
    assert.strictEqual(step.time, 300, 'shipped steps all carry time 300');
    assert.ok(inspected.placements.some((p) => p.table === step.placementTable), 'each step points at a placement');
  }
  const corner = inspected.placements.find((p) => p.x > 29 && p.z > 29);
  assert.ok(corner, 'the recorded ring corner (+29.4, -25, +29.4) must be present');
});

test('a step time is written into a copy, read back, and nothing else moves', { skip: available ? false : 'v116 extract not present' }, () => {
  const { dir, working, service } = harness();
  const before = sha(working);
  const inspected = service.inspectSequence({ file: working });
  const stepTable = inspected.steps[0].table;

  const output = path.join(dir, 'retimed.jsfb');
  const result = service.writeSequenceTiming({ file: working, table: stepTable, time: 450, output, confirm: true });
  assert.strictEqual(result.after, 450);
  assert.strictEqual(result.sourceUnchanged, true, 'the source must not change');

  const after = service.inspectSequence({ file: output });
  const changed = after.steps.find((s) => s.table === stepTable);
  assert.strictEqual(changed.time, 450, 'the edited step must read back 450');
  for (const step of after.steps.filter((s) => s.table !== stepTable)) {
    assert.strictEqual(step.time, 300, 'other steps must keep their shipped time');
  }
  assert.deepStrictEqual(
    after.placements.map((p) => [p.table, p.id, p.x, p.y, p.z]),
    inspected.placements.map((p) => [p.table, p.id, p.x, p.y, p.z]),
    'placements must be byte-for-byte unchanged'
  );
  assert.strictEqual(sha(working), before, 'the source must not change');

  assert.throws(
    () => service.writeSequenceTiming({ file: working, table: stepTable, time: 0, output: path.join(dir, 'x.jsfb'), confirm: true }),
    /whole number between 1 and 100000/
  );
});
