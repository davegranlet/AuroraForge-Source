const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const APP = 'C:/nt100-codebasemain/umbrella-app';
const { createRosterEditorService } = require(APP + '/electron/services/roster-editor-service');
const rp = require(APP + '/electron/archive-repackager');
const reader = require(APP + '/electron/cak-reader');

const workspace = 'C:/mods-2k26/ModsGoHere';
const outCak = 'C:/mods-2k26/Builds/ModsGoHere.cak';

const service = createRosterEditorService({
  appRoot: APP + '/app',
  bundledToolPath: (...parts) => path.join(APP, 'app', 'tools', ...parts),
  sharedSdbService: { getEngSdbPath: () => '', getState: () => ({ exists: false, engSdb: '', modsGoHere: workspace }) }
});

const before = service.readCharacterType(workspace, 903);
console.log('903 before', JSON.stringify({ type: before.type, typeName: before.types[before.type], hasTypeField: before.hasTypeField }));
if (before.type !== 1) {
  const saved = service.saveCharacterType(workspace, { wrestlerId: 903, type: 1, expectedSha256: before.sha256 });
  console.log('saved', JSON.stringify({ type: saved.type, typeName: saved.typeName, backup: path.basename(saved.backup), before: saved.sha256Before, after: saved.sha256After }));
}
const after = service.readCharacterType(workspace, 903);
console.log('903 after ', JSON.stringify({ type: after.type, typeName: after.types[after.type] }));

const built = rp.buildCak(workspace, outCak, {});
const cb = fs.readFileSync(outCak);
console.log('cak', outCak, cb.length, crypto.createHash('sha256').update(cb).digest('hex').toUpperCase());

const session = reader.openArchive(outCak, {});
for (const name of ['Roster/CharProfileTable.jsfb', 'Hide/HideCtrlData.hidelink.jsfb']) {
  const e = (session.files || []).find((f) => String(f.name || '').toLowerCase() === name.toLowerCase());
  console.log(name, e ? JSON.stringify({ expanded: e.expandedSize, stored: e.storedSize, compressed: e.compressed }) : 'MISSING');
}
