'use strict';
// Offline tests. Fixtures are hand-built here — no catalog rows from the input set.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCsv, resolveSchema, loadCatalog, resolveByMotion, resolveByPhysical,
  csaIdForMotion, csaPathFor, hex64, fnv1a64, countBy,
} = require('../src/catalog');

const HEAD = 'physical_cdef_id,logical_motion_id,duration_frames,cast_count,category,variant,cast_shape,label,source,mapping_kind,csa_path_hash,csa_entry_index,csa_vector_index';
const H = (m) => hex64(csaIdForMotion(m));

function line(cdef, motion, extra) {
  const e = Object.assign({ duration: 100, cast: 1, cat: 'Entrance', variant: 'Default', shape: 'Single', kind: 'explicit_direct', idx: 0, vec: 0 }, extra || {});
  const label = `${e.cat} / ${e.variant} / ${e.shape} - Cutscene ${motion} [CDEF ${cdef}]`;
  const hash = e.hash === undefined ? H(motion) : e.hash;
  return [cdef, motion, e.duration, e.cast, e.cat, e.variant, e.shape, label, 'CdefDatabase+CsaDatabase', e.kind, hash, e.idx, e.vec].join(',');
}
const doc = (...rows) => [HEAD].concat(rows).join('\r\n') + '\r\n';

test('parseCsv handles CRLF, quotes and doubled quotes', () => {
  const text = 'a,b\r\n"x,1","he said ""ok"""\r\n2,3\r\n';
  const { header, body } = parseCsv(text);
  assert.deepEqual(header, ['a', 'b']);
  assert.deepEqual(body[0].fields, ['x,1', 'he said "ok"']);
  assert.deepEqual(body[1].fields, ['2', '3']);
  assert.equal(body[0].line, 2);
});

test('parseCsv tolerates a UTF-8 BOM and LF endings', () => {
  const { header } = parseCsv('\uFEFFa,b\n1,2\n');
  assert.deepEqual(header, ['a', 'b']);
});

test('parseCsv reports an unterminated quote', () => {
  const { errors } = parseCsv('a,b\n"x,2\n');
  assert.equal(errors[0].code, 'csv_unterminated_quote');
});

test('resolveSchema accepts the shipped names', () => {
  const s = resolveSchema(HEAD.split(','));
  assert.equal(s.missing.length, 0);
  assert.equal(s.used.physicalCdefId, 'physical_cdef_id');
  assert.equal(s.used.logicalMotionId, 'logical_motion_id');
  assert.equal(s.used.durationFrames, 'duration_frames');
});

test('resolveSchema is case-insensitive and accepts aliases', () => {
  const s = resolveSchema(['Cutscene_Id', 'Motion_Id', 'End_Frame', 'Assignable_Cast_Count', 'Source_Category', 'Match_Variant', 'Shape']);
  assert.equal(s.missing.length, 0);
  assert.equal(s.used.physicalCdefId, 'cutscene_id');
  assert.equal(s.used.durationFrames, 'end_frame');
  assert.equal(s.used.castCount, 'assignable_cast_count');
  assert.equal(s.used.category, 'source_category');
});

test('resolveSchema reports the required fields that are absent', () => {
  const s = resolveSchema(['physical_cdef_id', 'logical_motion_id', 'label']);
  assert.deepEqual(s.missing.sort(), ['castCount', 'category', 'durationFrames']);
});

test('CSA identity reproduces the established FNV-1a64 path rule', () => {
  assert.equal(csaPathFor(100), 'cutscene/cutsceneassembly/100.jsfb');
  assert.equal(hex64(csaIdForMotion(100)), '0x04717BCA40BB3027');
  assert.equal(hex64(csaIdForMotion(1832)), '0xB274AB2C9991B3E0');
  assert.equal(fnv1a64(''), 0xcbf29ce484222325n);
});

test('a consistent catalog validates without errors', () => {
  const cat = loadCatalog(doc(
    line(1000100, 100),
    line(1100100, 100, { kind: 'explicit_segment', vec: 1, duration: 842, idx: 0 }),
    line(1000101, 101, { idx: 1 }),
  ));
  assert.equal(countBy(cat, 'error'), 0);
  assert.equal(cat.stats.rows, 3);
  assert.equal(cat.stats.logicalCutscenes, 2);
  assert.equal(cat.stats.hashChecked, 3);
  assert.equal(cat.stats.vectorGroupsOk, 2);
});

test('a physical id that breaks phase*100000+motion is an error', () => {
  const cat = loadCatalog(doc(line(1000100, 101)));
  const e = cat.diagnostics.find((d) => d.code === 'cdef_phase_rule');
  assert.ok(e, 'expected cdef_phase_rule');
  assert.equal(e.severity, 'error');
});

test('a redirect record reusing a donor slot is tolerated and reported', () => {
  const cat = loadCatalog(doc(
    line(1001832, 1832, { cat: 'Entrance', shape: 'Stable', cast: 4 }),
    line(1001832, 1880, { kind: 'explicit_redirect', cat: 'Entrance', shape: 'Stable', cast: 4 }),
  ));
  assert.equal(countBy(cat, 'error'), 0);
  assert.ok(cat.diagnostics.some((d) => d.code === 'cdef_redirect_reuse'));
});

test('a duplicate physical id without a redirect flag is an error', () => {
  const cat = loadCatalog(doc(line(1000100, 100), line(1000100, 101)));
  assert.ok(cat.diagnostics.some((d) => d.code === 'cdef_duplicate' && d.severity === 'error'));
});

test('a wrong CSA hash is an error, an absent hash column is not', () => {
  const bad = loadCatalog(doc(line(1000100, 100, { hash: '0x0000000000000001' })));
  assert.ok(bad.diagnostics.some((d) => d.code === 'csa_hash_mismatch' && d.severity === 'error'));
  const noHash = loadCatalog('physical_cdef_id,logical_motion_id,duration_frames,cast_count,category\n1000100,100,100,1,Entrance\n');
  assert.equal(countBy(noHash, 'error'), 0);
  assert.equal(noHash.stats.hashChecked, 0);
});

test('a sparse phase vector is reported as a gap, not an error', () => {
  const cat = loadCatalog(doc(
    line(1000100, 100, { vec: 0 }),
    line(1100100, 100, { vec: 2, kind: 'explicit_segment' }),
  ));
  assert.equal(countBy(cat, 'error'), 0);
  assert.ok(cat.diagnostics.some((d) => d.code === 'vector_index_gap'));
});

test('rows with the wrong field count or non-numeric ids are rejected, not fatal', () => {
  const cat = loadCatalog([HEAD, '1000100,100', 'abc,100,100,1,Entrance,,,,,,,,'].join('\n'));
  assert.equal(cat.stats.rows, 0);
  assert.equal(cat.rejected.length, 2);
  assert.equal(countBy(cat, 'error'), 0);
  assert.equal(countBy(cat, 'warn'), 2);
});

test('a missing required header column stops row parsing with one clear error', () => {
  const cat = loadCatalog('physical_cdef_id,logical_motion_id,label\n1000100,100,x\n');
  assert.ok(cat.diagnostics.some((d) => d.code === 'header_missing_required'));
  assert.equal(cat.stats.rows, 0);
});

test('an empty file is an error', () => {
  const cat = loadCatalog('');
  assert.ok(cat.diagnostics.some((d) => d.code === 'catalog_empty'));
});

test('profile expectations are supplied by the caller, not hardcoded', () => {
  const body = doc(line(1000100, 100));
  const ok = loadCatalog(body, { expected: { rows: 1, logical: 1 } });
  assert.equal(countBy(ok, 'error'), 0);
  const wrong = loadCatalog(body, { expected: { rows: 2, logical: 1 } });
  assert.ok(wrong.diagnostics.some((d) => d.code === 'profile_rows'));
  const digest = loadCatalog(body, { expected: { sha256: '00' } });
  assert.ok(digest.diagnostics.some((d) => d.code === 'profile_sha256'));
});

test('motion and physical lookups return every record of a scene', () => {
  const cat = loadCatalog(doc(
    line(1000100, 100, { vec: 0 }),
    line(1100100, 100, { vec: 1, kind: 'explicit_segment' }),
    line(1200100, 100, { vec: 2, kind: 'explicit_segment' }),
  ));
  assert.equal(resolveByMotion(cat, 100).length, 3);
  assert.equal(resolveByMotion(cat, 999).length, 0);
  assert.equal(resolveByPhysical(cat, 1100100)[0].csaVectorIndex, 1);
});

test('zero cast count is informational, not a failure', () => {
  const cat = loadCatalog(doc(line(1000995, 995, { cast: 0 })));
  assert.equal(countBy(cat, 'error'), 0);
  assert.ok(cat.diagnostics.some((d) => d.code === 'cast_count_zero'));
});
