'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const source = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe', 'Particle', 'gamejptclconfig.jsfb');

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

test('the particle catalogue accepts the generic duplicate writer', () => {
  const before = sha(source);
  const output = path.join(os.tmpdir(), 'aurora-particle-duplicate-' + process.pid + '.jsfb');
  try {
    const service = createJsfbEditorService({ appRoot, bundledToolPath: () => '' });
    const targets = service.listDuplicateTargets(source);
    const vector = targets.vectors.reduce((best, item) => (!best || item.count > best.count ? item : best), null);
    assert.ok(vector, 'no record vector found');
    assert.strictEqual(vector.count, 152);
    const last = vector.records[vector.records.length - 1];
    assert.ok(last.idField, 'last row has no identity field');
    const result = service.duplicateRecord(source, output, {
      vectorOffset: vector.vectorOffset,
      recordIndex: last.index,
      idField: 0,
      newId: 999999
    });
    assert.strictEqual(result.countBefore, 152);
    assert.strictEqual(result.countAfter, 153);
    assert.strictEqual(result.verification.countDelta, 1);
    assert.strictEqual(result.verification.existingRowsIdentical, 152);
    assert.ok(result.verification.referencesVerified > 0);
    assert.strictEqual(result.verification.shapesPreserved, true);
    assert.strictEqual(sha(source), before, 'the source fixture must be unchanged');
    assert.ok(fs.existsSync(output));
  } finally {
    if (fs.existsSync(output)) fs.unlinkSync(output);
  }
});
