// End-to-end proof: change a named lights field through the field map, confirm
// only that field's bytes move, and let the reference oracle re-read the value.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const M = require('C:/nt100-codebasemain/animation/tools/arenafx-lights-map.js');
const { tableAt } = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib.js');

const root = 'C:/nt100-codebasemain';
const jsfb = root + '/animation/tools/fixtures/lights/Ceiling_Lighting_Dim_Lighting.jsfb';
const oracleJson = root + '/animation/tools/fixtures/lights/oracle-ceiling-dim-lighting.json';
const oracleFixture = oracleJson;
const map = JSON.parse(fs.readFileSync(root + '/inventory/6th-tools/arenafx-lights-field-map.json', 'utf8'));

const RECORD_ID = Number(process.argv[2] || 866821162);
const TYPE = process.argv[3] || 'Tbl_6';
const KEY = process.argv[4] || 'brightness';
const NEW = Number(process.argv[5] || 123.5);

// Resolve "f0.f1" style paths to a concrete field.
function resolve(buf, table, fieldPath) {
  const parts = fieldPath.split('.');
  let t = tableAt(buf, table);
  for (let i = 0; i < parts.length - 1; i++) {
    const id = Number(parts[i].replace(/^f/, ''));
    const f = t.fields.find((x) => x.field === id);
    if (!f) throw new Error('path segment f' + id + ' absent');
    const next = f.at + buf.readUInt32LE(f.at);
    t = tableAt(buf, next);
    if (!t) throw new Error('path segment f' + id + ' is not a table');
  }
  const last = Number(parts[parts.length - 1].replace(/^f/, ''));
  const f = t.fields.find((x) => x.field === last);
  if (!f) throw new Error('field f' + last + ' absent');
  return f;
}

const buf = Buffer.from(fs.readFileSync(jsfb));
const a = M.analyse(jsfb, oracleFixture);
const sample = a.samples.find((s) => s.type === TYPE && s.id === RECORD_ID);
if (!sample) throw new Error('record/sample not found');
const fieldPath = map.types[TYPE].fields[KEY];
if (!fieldPath) throw new Error('key not in map');
const field = resolve(buf, sample.payload, fieldPath.replace(/#str$/, ''));
const before = field.size === 1 ? buf.readUInt8(field.at) : buf.readFloatLE(field.at);
if (field.size === 1) buf.writeUInt8(NEW & 0xff, field.at);
else if (field.size === 2) buf.writeUInt16LE(NEW & 0xffff, field.at);
else buf.writeFloatLE(NEW, field.at);

const out = path.join(process.env.TEMP || os.tmpdir(), 'opencode', 'lights-patched', 'patched-' + path.basename(jsfb));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, buf);

const src = fs.readFileSync(jsfb);
const diff = [];
for (let i = 0; i < src.length; i++) if (src[i] !== buf[i]) diff.push(i);
console.log('file', out);
console.log('patched', TYPE + '.' + KEY, '(' + fieldPath + ')', 'at', field.at, before, '->', NEW);
console.log('changed byte offsets', diff.join(','), '(count ' + diff.length + ')');
if (diff.some((o) => o < field.at || o >= field.at + field.size)) throw new Error('write escaped the field');

const outJson = out.replace(/\.jsfb$/, '.json');
execFileSync('python', [root + '/animation/tools/arenafx-oracle.py', out, outJson], { stdio: 'pipe' });
const patched = JSON.parse(fs.readFileSync(outJson, 'utf8'));
let found = null;
(function walk(n) {
  if (n.id === RECORD_ID) found = n;
  for (const c of n.children || []) walk(c);
})(patched);
const entry = found.entries.find((e) => e.data_type === TYPE);
const got = KEY.split('.').reduce((o, k) => (o == null ? o : o[k]), entry.data);
const norm = typeof got === 'boolean' ? (got ? 1 : 0) : got;
console.log('oracle re-read for record', RECORD_ID, TYPE + '.' + KEY, '=', got);
if (norm !== NEW) throw new Error('oracle did not read back the patched value');
console.log('OK: named field edit round-trips through the reference oracle');
