'use strict';
// Tests for the ArenaFX show-asset field map (animation/tools/arenafx-showassets-map.js).
//
// The map is derived from an independent reference oracle
// (FXEngine.dll !Deserialize_ShowAssets_26) and re-verified against checked-in,
// provenance-hashed show-asset fixtures. Show assets are a recursive tree, so
// these tests also prove the tree walker (pre-order + per-node identifiers)
// and the group/presence rule, not just scalar values.
//
// A full-corpus sweep (499 files, 91k nodes) is available but needs the v116
// extract and its oracle dumps; it is skipped cleanly when that external set is
// not configured (ARENAFX_SHOWASSETS_SWEEP=<dir containing pairs.json>).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const S = require('./arenafx-showassets-map.js');

const FIXDIR = path.join(__dirname, 'fixtures', 'arenafx', 'showassets');
const MAP = path.join(__dirname, '..', '..', 'inventory', '6th-tools', 'arenafx-showassets-field-map.json');

const FIXTURES = [
  { jsfb: 'nameplate_10100_THE_ROCK.jsfb', oracle: 'oracle-nameplate_10100_THE_ROCK.json' },
  { jsfb: 'nameplate_0735_WCW_FALLBRAWL_94.jsfb', oracle: 'oracle-nameplate_0735_WCW_FALLBRAWL_94.json' },
  { jsfb: 'locator_0681_ARMAGEDDON_08.jsfb', oracle: 'oracle-locator_0681_ARMAGEDDON_08.json' },
  { jsfb: 'result_0735_WCW_FALLBRAWL_94.jsfb', oracle: 'oracle-result_0735_WCW_FALLBRAWL_94.json' },
];

function loadMap() {
  return JSON.parse(fs.readFileSync(MAP, 'utf8'));
}

function verifyFixture(f, types) {
  return S.verifyFile(path.join(FIXDIR, f.jsfb), path.join(FIXDIR, f.oracle), types);
}

test('show-asset fixtures match the declared field map', () => {
  const map = loadMap();
  let checks = 0;
  for (const f of FIXTURES) {
    const r = verifyFixture(f, map.types);
    assert.deepStrictEqual(r.failures, [], f.jsfb + ' mismatches');
    assert.ok(r.nodes > 0, f.jsfb + ' has no nodes');
    assert.deepStrictEqual(Object.keys(r.unmapped), [], f.jsfb + ' has keys outside the map');
    checks += r.checks;
  }
  assert.ok(checks >= 500, 'expected at least 500 verified key checks, got ' + checks);
});

test('the tree walker reproduces the oracle pre-order sequence', () => {
  for (const f of FIXTURES) {
    const file = S.readFile(path.join(FIXDIR, f.jsfb));
    const oracle = S.readOracle(path.join(FIXDIR, f.oracle));
    const orows = S.oracleRows(oracle);
    assert.strictEqual(file.rows.length, orows.length, f.jsfb + ' node count');
    for (let i = 0; i < file.rows.length; i++) {
      assert.strictEqual(file.rows[i].identifier, orows[i].node.identifier, f.jsfb + ' node ' + i + ' identifier');
      assert.strictEqual(file.rows[i].depth, orows[i].depth, f.jsfb + ' node ' + i + ' depth');
    }
    // Every walked node really is a table reached through f55 from its parent.
    const parents = file.rows.filter((r) => r.depth === 0);
    assert.strictEqual(parents.length, file.parsed.projects.count, f.jsfb + ' project roots');
  }
});

test('map documents the recursive record model and the wiring-critical keys', () => {
  const map = loadMap();
  assert.strictEqual(map.function, 'Deserialize_ShowAssets_26');
  assert.strictEqual(map.ident, 'Scre');
  assert.strictEqual(map.recordModel.root.nothingField, 2);
  assert.strictEqual(map.recordModel.root.projectNodesField, 3);
  assert.strictEqual(map.recordModel.node.identifierField, 1);
  assert.strictEqual(map.recordModel.node.childrenField, 55);
  assert.strictEqual(map.recordModel.node.detailsField, 56);
  assert.strictEqual(map.recordModel.assetDetail.dataTypeField, 1);
  assert.strictEqual(map.recordModel.assetDetail.payloadField, 2);

  const node = map.types.node_entry;
  const pathOf = (k) => node.fields[k] && node.fields[k].path;
  assert.strictEqual(pathOf('identifier'), 'f1#str');
  assert.strictEqual(pathOf('asset_path'), 'f0');
  assert.strictEqual(pathOf('asset_type'), 'f2');
  assert.deepStrictEqual(node.fields.asset_type.enum, {
    1: 'Font', 2: 'Texture_1', 5: 'Texture_2', 6: 6, 7: 'Movie', 8: 'Common_UI',
  });
  assert.strictEqual(pathOf('location.x'), 'f3.f0');
  assert.strictEqual(pathOf('location.y'), 'f3.f1');
  assert.strictEqual(pathOf('dimension.x'), 'f4.f0');
  assert.strictEqual(pathOf('scale.y'), 'f5.f1');
  assert.strictEqual(pathOf('rotation.z'), 'f6.f2');
  assert.strictEqual(pathOf('color.a'), 'f8.f3');
  assert.strictEqual(pathOf('text_alignment'), 'f9');
  assert.deepStrictEqual(node.fields.text_alignment.enum, { 1: 'Center' });
  assert.strictEqual(pathOf('enable_text_gradient'), 'f10');
  assert.strictEqual(pathOf('string_id'), 'f11');
  assert.strictEqual(pathOf('text_wrap'), 'f12');
  assert.strictEqual(pathOf('unk_15'), 'f14');
  assert.strictEqual(pathOf('unk_17'), 'f16');
  assert.strictEqual(pathOf('enable_slug_font_drop_shadow'), 'f19');
  assert.strictEqual(pathOf('unk_23'), 'f22');
  assert.strictEqual(pathOf('unk_24.y'), 'f23.f1');
  assert.strictEqual(pathOf('unk_27.y'), 'f26.f1');
  assert.strictEqual(pathOf('unk_29.z'), 'f28.f2');
  assert.strictEqual(pathOf('unk_30.x'), 'f29.f0');
  assert.strictEqual(pathOf('unk_34'), 'f33');
  assert.strictEqual(pathOf('text_leading'), 'f34');
  assert.strictEqual(pathOf('null_field'), 'f39');
  assert.strictEqual(pathOf('unk_55'), 'f54');
  assert.strictEqual(pathOf('matchup_alpha_mask'), 'f53');

  // Group-only keys are presence-mapped, including the empty ones.
  assert.strictEqual(node.groups.skew.path, 'f7');
  assert.strictEqual(node.groups.skew.derived, 'presence');
  assert.strictEqual(node.groups.unk_26.path, 'f25');
  assert.strictEqual(node.groups.rotation.path, 'f6');

  // Detail envelope + the entrance-relevant Animation payload.
  assert.strictEqual(map.types.asset_detail.fields.data_type.path, 'f1');
  assert.strictEqual(map.types.asset_detail.fields.data_type.enum[154], 'Animation');
  const animation = map.types.asset_detail_data['154'];
  assert.strictEqual(animation.fields.show_animations_jsfb.path, 'f0');
  assert.strictEqual(animation.fields.id.path, 'f1');

  // Every mapped key carries measured evidence, there are no conflicts, and the
  // only declared resolver gap is the documented Extra_Asset field.
  for (const [key, spec] of Object.entries(node.fields)) {
    assert.ok(spec.evidence && spec.evidence.checks > 0, key + ' has no evidence');
  }
  assert.deepStrictEqual(map.types.node_entry.unresolved, []);
  assert.deepStrictEqual(map.types.asset_detail.unresolved, []);
  assert.deepStrictEqual(map.types.asset_detail_data['154'].unresolved, []);
  assert.deepStrictEqual(map.types.asset_detail_data['328'].unresolved, ['unk_1.x', 'unk_1.y', 'unk_1.z']);
  assert.deepStrictEqual(map.conflicts, []);
});

test('a deliberately wrong mapping is rejected', () => {
  const map = loadMap();
  const bad = JSON.parse(JSON.stringify(map));
  const n = bad.types.node_entry;
  n.fields.asset_path.path = 'f1#str'; // identifier, not the path hash
  n.fields['location.x'].path = 'f3.f1'; // wrong axis
  n.fields['unk_30.x'].path = 'f29.f1'; // wrong axis
  n.fields.asset_type.path = 'f0'; // 64-bit hash is not the enum
  n.groups.skew.path = 'f6'; // rotation, not skew
  bad.types.asset_detail_data['154'].fields.show_animations_jsfb.path = 'f1'; // id, not jsfb
  let checks = 0;
  let failures = 0;
  for (const f of FIXTURES) {
    const r = verifyFixture(f, bad.types);
    checks += r.checks;
    failures += r.failures.length;
  }
  assert.ok(checks >= 500, 'negative control produced too few checks: ' + checks);
  assert.ok(failures > 0, 'verifier accepted a known-wrong mapping');
});

test('checked-in oracles still describe the checked-in files', () => {
  for (const f of FIXTURES) {
    const doc = JSON.parse(fs.readFileSync(path.join(FIXDIR, f.oracle), 'utf8'));
    const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(FIXDIR, f.jsfb))).digest('hex').toUpperCase();
    assert.strictEqual(doc.sourceSha256, sha, f.jsfb + ' changed without regenerating its oracle');
    assert.strictEqual(doc.function, 'Deserialize_ShowAssets_26');
    assert.ok(Array.isArray(doc.project_show_assets));
    const file = S.readFile(path.join(FIXDIR, f.jsfb));
    assert.strictEqual(file.rows.length, S.oracleRows(doc).length, f.jsfb + ' node/oracle count drift');
  }
});

test('full-corpus sweep (external fixture set)', (t) => {
  const dir = process.env.ARENAFX_SHOWASSETS_SWEEP;
  const pairsPath = dir ? path.join(dir, 'pairs.json') : null;
  if (!pairsPath || !fs.existsSync(pairsPath)) {
    t.skip('external show-asset oracle sweep not available (set ARENAFX_SHOWASSETS_SWEEP)');
    return;
  }
  const map = loadMap();
  const pairs = JSON.parse(fs.readFileSync(pairsPath, 'utf8'));
  let checks = 0;
  let failures = 0;
  for (const p of pairs) {
    const r = S.verifyFile(p.jsfb, p.oracle, map.types);
    checks += r.checks;
    failures += r.failures.length;
  }
  assert.strictEqual(failures, 0, 'sweep mismatches: ' + failures);
  assert.ok(checks >= 4000000, 'expected millions of sweep checks, got ' + checks);
});
