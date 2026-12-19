#!/usr/bin/env node
'use strict';
// Aurora Forge — Create-a-Prop / prop-profile generator (2K26).
//
// Equivalent of prop_profile_generator's export operation, without Blender:
// takes a JSON plan and emits a `.propsprofile` in the exact shipped grammar
//   PROP,<prop_id>,<x>,<y>,<z>,<rx>,<ry>,<rz>,<state_id>;
// using the addon's own 47-prop catalog and state ids.
//
//   node generate-2k26-propsprofile.js plan.json out.propsprofile [--catalog props.json]
//
// plan.json: [{ "prop": "CHAIR", "state": "Default",
//               "position": [x,y,z], "rotation": [rx,ry,rz] }, ...]
const fs = require('fs');
const path = require('path');

const DEFAULT_CATALOG = path.join(__dirname, 'fixtures', 'props', 'props.json');

function loadCatalog(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!raw || !Array.isArray(raw.props) || !raw.state_definitions) throw new Error('catalog needs "props" and "state_definitions"');
  const byKey = new Map();
  for (const p of raw.props) byKey.set(String(p.key).toUpperCase(), p);
  return { states: raw.state_definitions, byKey };
}

function generate(plan, catalogFile = DEFAULT_CATALOG) {
  const catalog = loadCatalog(catalogFile);
  if (!Array.isArray(plan) || !plan.length) throw new Error('plan must be a non-empty array');
  const lines = [];
  const resolved = [];
  for (const [i, item] of plan.entries()) {
    const key = String(item.prop || '').toUpperCase();
    const prop = catalog.byKey.get(key);
    if (!prop) throw new Error('row ' + i + ': unknown prop ' + JSON.stringify(item.prop));
    if (typeof prop.prop_id !== 'number') throw new Error('row ' + i + ': catalog has no prop_id for ' + key);

    const stateName = item.state === undefined ? 'Default' : String(item.state);
    const stateId = catalog.states[stateName];
    if (typeof stateId !== 'number') throw new Error('row ' + i + ': unknown state ' + JSON.stringify(stateName));
    if (prop.states && !Object.prototype.hasOwnProperty.call(prop.states, stateName)) {
      throw new Error('row ' + i + ': prop ' + key + ' has no state ' + JSON.stringify(stateName) + ' (has ' + Object.keys(prop.states).join(', ') + ')');
    }
    const pos = item.position || [0, 0, 0];
    const rot = item.rotation || [0, 0, 0];
    if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite)) throw new Error('row ' + i + ': position needs 3 numbers');
    if (!Array.isArray(rot) || rot.length !== 3 || !rot.every(Number.isFinite)) throw new Error('row ' + i + ': rotation needs 3 numbers');

    const line = 'PROP,' + prop.prop_id + ',' +
      pos.map(v => Number(v).toFixed(3)).join(',') + ',' +
      rot.map(v => Number(v).toFixed(3)).join(',') + ',' +
      stateId + ';';
    lines.push(line);
    resolved.push({ row: i, prop: key, propId: prop.prop_id, state: stateName, stateId, line });
  }
  return { text: lines.join('\n') + '\n', lines: lines.length, resolved };
}

function writeProfile(planFile, outFile, catalogFile) {
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const result = generate(plan, catalogFile);
  fs.writeFileSync(outFile, result.text, 'utf8');
  // verify by re-parsing the emitted lines with the same grammar
  const text = fs.readFileSync(outFile, 'utf8');
  const rows = text.trim().split('\n').map((line, i) => {
    const parts = line.replace(/;$/, '').split(',');
    if (parts.length !== 9 || parts[0] !== 'PROP') throw new Error('emitted line ' + i + ' does not match PROP grammar');
    return parts;
  });
  return {
    output: path.resolve(outFile),
    rows: rows.length,
    bytes: Buffer.byteLength(text, 'utf8'),
    sha256: require('crypto').createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex').toUpperCase(),
    resolved: result.resolved,
  };
}

module.exports = { generate, writeProfile, loadCatalog };

if (require.main === module) {
  const [planFile, outFile] = process.argv.slice(2);
  if (!planFile || !outFile) { console.error('usage: node generate-2k26-propsprofile.js <plan.json> <out.propsprofile> [--catalog props.json]'); process.exit(2); }
  const i = process.argv.indexOf('--catalog');
  console.log(JSON.stringify(writeProfile(planFile, outFile, i < 0 ? undefined : process.argv[i + 1]), null, 2));
}
