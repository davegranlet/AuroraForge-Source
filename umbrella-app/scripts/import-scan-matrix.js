'use strict';
const fs = require('fs');
const path = require('path');
const { detectImportSource } = require('C:/nt100-codebasemain/umbrella-app/electron/services/import-detectors');
const { classifyMod, deriveAdditiveName } = require('C:/nt100-codebasemain/umbrella-app/electron/services/additive-entrance-converter');
const L = require('C:/nt100-codebasemain/umbrella-app/app/tools/entry-studio/tools/jsfb-append-lib');

const ROOTS = [
  { id: 'game-imports', root: 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\imports' }
];
const STOCK_CSA = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\phase4-stock\\CsaDatabase.jsfb';
const ALL10 = 'C:\\nt100-codebasemain\\outputs\\import-feature-20261203\\IMPORT-SCAN-ALL-10.json';
const enriched = new Map();
if (require('fs').existsSync(ALL10)) {
  for (const row of JSON.parse(require('fs').readFileSync(ALL10, 'utf8')).children || []) enriched.set(row.name, row);
}
const OUT = 'C:\\nt100-codebasemain\\outputs\\import-feature-20261203\\IMPORT-SCAN-MATRIX.json';
const log = () => {};

function mapStatus(plan, additive) {
  if (additive) {
    if (additive.status === 'yes') return 'convertible-additive';
    if (additive.status === 'refuse') return 'quarantined';
    return 'must-ask';
  }
  if (plan.kind === 'unsupported-adapter') return 'unsupported-adapter';
  if (plan.kind === 'archive-payload') return 'extract-archive';
  if (plan.kind === 'incomplete-cae-payload') return 'quarantined';
  if (plan.kind === 'tribute') return 'must-ask';
  if (plan.kind === 'unknown') return 'unknown';
  return plan.kind;
}

function csaVariant(motion) {
  if (!require('fs').existsSync(STOCK_CSA)) return null;
  const buffer = require('fs').readFileSync(STOCK_CSA);
  const { root } = L.readHeader(buffer, 'Cont');
  const vec = L.readVector(buffer, L.followChain(buffer, root, [0]));
  for (const at of vec.tables) {
    if (!at) continue;
    const table = L.tableAt(buffer, at);
    if (!table) continue;
    const f1 = L.fieldByIndex(table, 1);
    if (!f1 || f1.size !== 4 || buffer.readUInt32LE(f1.at) !== motion) continue;
    const field = L.fieldByIndex(table, 4);
    if (!field) return null;
    const atValue = field.at + buffer.readUInt32LE(field.at);
    const length = buffer.readUInt32LE(atValue);
    return buffer.toString('utf8', atValue + 4, atValue + 4 + length);
  }
  return null;
}

function scanChild(rootId, full, name, depth = 0) {
  const plan = detectImportSource(full, { log });
  let additive = null;
  if (/cae|tribute|gorilla/i.test(plan.kind) && plan.kind !== 'gorilla-invalid' && plan.kind !== 'discovery-extracted-tree') {
    try { additive = classifyMod(full); } catch (error) { additive = { status: 'error', reason: error.message }; }
  }
  const status = mapStatus(plan, additive);
  let additiveDerived = null;
  if (additive) {
    try { additiveDerived = additive.derivedName || deriveAdditiveName(full).name; } catch (_error) { additiveDerived = null; }
  }
  let finalStatus = status;
  let finalReason = additive ? additive.reason : (plan.items && plan.items[0] ? plan.items[0].reason : '');
  let tagVariant = null;
  if (additive && additive.status === 'yes') {
    tagVariant = csaVariant(additive.sourceId);
    if (tagVariant && tagVariant !== 'Single') {
      finalStatus = 'must-ask';
      finalReason = 'Complete five-phase CAE, but stock source entrance ' + additive.sourceId + ' is a ' + tagVariant + ' entrance; the reviewed converter creates single-entrance rows and tag registration is not implemented.';
    }
  }
  const row = {
    root: rootId,
    folder: name,
    path: full,
    kind: plan.kind,
    status: finalStatus,
    detectedType: plan.payloadClass
      || (additive && additive.status === 'yes' ? (tagVariant && tagVariant !== 'Single' ? 'cae-entrance-tag' : 'additive-entrance-cae')
        : plan.kind === 'loose-cae-payload' ? 'cae-entrance-payload'
          : plan.kind === 'archive-payload' ? 'archive'
            : plan.kind),
    payloadClass: plan.payloadClass || null,
    missingAdapter: plan.missingAdapter || null,
    sourceId: additive ? additive.sourceId : null,
    derivedName: additiveDerived,
    missingPhases: additive ? additive.missingPhases : [],
    extras: additive ? (additive.extras || []).length : (plan.extras || []).length,
    reason: finalReason,
    counts: plan.counts || null,
    warnings: plan.warnings || []
  };
  if (additive && additive.status === 'yes' && tagVariant && tagVariant !== 'Single' && row.counts) {
    row.counts.accepted = 0;
    row.counts.mustAsk = row.counts.total;
  }
  const detail = enriched.get(name);
  if (detail) {
    row.status = detail.status;
    row.detectedType = detail.detectedType;
    row.reason = detail.reason;
    row.nextAction = detail.nextAction;
    row.installable = detail.installable;
    row.convertible = detail.convertible;
    row.needsExtraction = detail.needsExtraction;
    row.needsNewAdapter = detail.needsNewAdapter;
  }
  // One-level container expansion for folders like Grix/.
  if (depth === 0 && status === 'unknown' && row.counts && row.counts.total === 0) {
    const subs = fs.readdirSync(full, { withFileTypes: true }).filter((e) => e.isDirectory());
    if (subs.length) {
      const children = subs.map((e) => scanChild(rootId, path.join(full, e.name), name + '/' + e.name, 1));
      return { ...row, status: 'container', children };
    }
  }
  return row;
}

const rows = [];
for (const { id, root } of ROOTS) {
  if (!fs.existsSync(root)) continue;
  const entries = fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  for (const entry of entries) rows.push(scanChild(id, path.join(root, entry.name), entry.name));
}
const flat = rows.flatMap((row) => row.children ? row.children : [row]);
const summary = {
  total: flat.length,
  byStatus: {},
  byRoot: {},
  byKind: {}
};
for (const row of flat) {
  summary.byStatus[row.status] = (summary.byStatus[row.status] || 0) + 1;
  summary.byRoot[row.root] = (summary.byRoot[row.root] || 0) + 1;
  summary.byKind[row.kind] = (summary.byKind[row.kind] || 0) + 1;
}
const report = { schema: 'auroraforge/import-scan-matrix/v1', createdAt: new Date().toISOString(), planOnly: true, noWrites: true, roots: ROOTS, summary, rows };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
const csv = ['root,folder,kind,status,detectedType,sourceId,derivedName,missingPhases,extras,fileCount,bytes,installable,convertible,needsExtraction,needsNewAdapter,reason,nextAction']
  .concat(flat.map((r) => [r.root, r.folder, r.kind, r.status, r.detectedType ?? '', r.sourceId ?? '', r.derivedName ?? '', r.missingPhases.join('|'), r.extras, r.counts ? r.counts.total : '', r.counts ? r.counts.bytes : '', r.installable ?? '', r.convertible ?? '', r.needsExtraction ?? '', r.needsNewAdapter ?? '', String(r.reason || '').replace(/"/g, '""'), String(r.nextAction || '').replace(/"/g, '""')].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')))
  .join('\n');
fs.writeFileSync(OUT.replace(/\.json$/, '.csv'), csv + '\n', 'utf8');
console.log(JSON.stringify({ output: OUT, summary, convertible: flat.filter((r) => r.status === 'convertible-additive').map((r) => ({ root: r.root, folder: r.folder, sourceId: r.sourceId, derivedName: r.derivedName })), mustAsk: flat.filter((r) => r.status === 'must-ask').map((r) => ({ folder: r.folder, sourceId: r.sourceId, reason: r.reason, missing: r.missingPhases })), unsupported: flat.filter((r) => r.status === 'unsupported-adapter').map((r) => r.folder) }, null, 2));
