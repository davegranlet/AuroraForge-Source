'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const CASES = [
  { file: path.join(skeleton, 'Championship_Titles', 'BeltDataTable.jsfb'), before: 105, after: 106 },
  { file: path.join(skeleton, 'Belts', 'BeltsData', 'BeltsData_AssetMap.jsfb'), before: 110, after: 111 }
];

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

for (const item of CASES) {
  test('generic duplicate writes ' + path.basename(item.file), () => {
    const before = sha(item.file);
    const output = path.join(os.tmpdir(), 'aurora-belt-' + process.pid + '-' + path.basename(item.file));
    try {
      const service = createJsfbEditorService({ appRoot, bundledToolPath: () => '' });
      const targets = service.listDuplicateTargets(item.file);
      const vector = targets.vectors.reduce((best, entry) => (!best || entry.count > best.count ? entry : best), null);
      assert.strictEqual(vector.count, item.before);
      const last = vector.records[vector.records.length - 1];
      assert.ok(last.idField);
      const result = service.duplicateRecord(item.file, output, { vectorOffset: vector.vectorOffset, recordIndex: last.index, idField: 0, newId: 999999 });
      assert.strictEqual(result.countBefore, item.before);
      assert.strictEqual(result.countAfter, item.after);
      assert.strictEqual(result.verification.countDelta, 1);
      assert.strictEqual(result.verification.existingRowsIdentical, item.before);
      assert.strictEqual(result.verification.shapesPreserved, true);
      assert.strictEqual(sha(item.file), before);
    } finally {
      if (fs.existsSync(output)) fs.unlinkSync(output);
    }
  });
}
