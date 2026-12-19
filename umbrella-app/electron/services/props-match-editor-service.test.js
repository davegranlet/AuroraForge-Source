'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPropsMatchEditorService } = require('./props-match-editor-service');

const fixtureRoot = path.resolve(__dirname, '../../../.local/tribute-attire-parity-probe-20261107/BakeMe');
const positionsFixture = path.join(fixtureRoot, 'Environment/EnvironmentSetup/PropsPositions.jsfb');
const propsSetFixture = path.join(fixtureRoot, 'Environment/PropsSet/PropsSet_Gameplay_LadderMatch_0.jsfb');

test('service inspects and saves a verified PropsPositions copy', (t) => {
  if (!fs.existsSync(positionsFixture) || !fs.existsSync(propsSetFixture)) {
    return t.skip(`local PropsPositions/PropsSet evidence fixtures are unavailable under ${fixtureRoot}`);
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-props-match-'));
  try {
    const original = fs.readFileSync(positionsFixture);
    const originalHash = crypto.createHash('sha256').update(original).digest('hex');
    const service = createPropsMatchEditorService();
    const positions = service.inspectPositions(positionsFixture);
    const propsSet = service.inspectPropsSet(propsSetFixture);
    assert.deepEqual(positions.vectors.map((vector) => vector.count), [28, 5, 32, 5, 1]);
    assert.equal(positions.referenceMatchOptions.length, 32);
    assert.equal(positions.matchRows.find((row) => row.matchId === 28).v116MatchOption, 'LADDER / ONE ON ONE');
    assert.equal(positions.matchRows.find((row) => row.matchId === 152).v116PropsSetName, 'PropsSet_Gameplay_PartyMode.jsfb');
    assert.equal(propsSet.hash, '0x5E08DD42AFF15B15');

    const output = path.join(temp, 'PropsPositions.jsfb');
    const saved = service.saveCopy(positionsFixture, propsSetFixture, output, 200);
    assert.equal(saved.vectors[2].count, 33);
    assert.ok(saved.matchRows.some((row) => row.matchId === 200 && row.propsSetHash === propsSet.hash));
    assert.equal(saved.sourceSha256, originalHash);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(positionsFixture)).digest('hex'), originalHash);
    assert.throws(() => service.saveCopy(positionsFixture, propsSetFixture, output, 201), /already exists/);
    assert.throws(() => service.saveCopy(positionsFixture, propsSetFixture, positionsFixture, 201), /separate copy/);
    assert.throws(() => service.saveCopy(positionsFixture, propsSetFixture, path.join(temp, 'bad.jsfb'), 256), /0 to 255/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
