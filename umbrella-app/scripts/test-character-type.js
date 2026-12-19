const fs = require('fs');
const path = require('path');
const APP = 'C:/nt100-codebasemain/umbrella-app';
const { createRosterEditorService } = require(APP + '/electron/services/roster-editor-service');

const root = 'D:/WWE2k26-resources/demo/test/Hide/rebuild/type-test';
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'Roster'), { recursive: true });
const source = 'C:/mods-2k26/ModsGoHere/Roster/CharProfileTable.jsfb';
console.log('source exists', fs.existsSync(source));
fs.copyFileSync(source, path.join(root, 'Roster', 'CharProfileTable.jsfb'));

const service = createRosterEditorService({
  appRoot: APP + '/app',
  bundledToolPath: (...parts) => path.join(APP, 'app', 'tools', ...parts),
  sharedSdbService: { getEngSdbPath: () => '', getState: () => ({ exists: false, engSdb: '', modsGoHere: root }) }
});

const a = service.readCharacterType(root, 273);
console.log('273 before', JSON.stringify({ type: a.type, typeName: a.types[a.type], hasTypeField: a.hasTypeField }));
const saved = service.saveCharacterType(root, { wrestlerId: 273, type: 1, expectedSha256: a.sha256 });
console.log('saved', JSON.stringify({ type: saved.type, typeName: saved.typeName, backup: path.basename(saved.backup) }));
const b = service.readCharacterType(root, 273);
console.log('273 after', b.type, b.types[b.type]);

const locked = service.readCharacterType(root, 192);
console.log('192 before', JSON.stringify({ type: locked.type, hasTypeField: locked.hasTypeField }));
const savedLocked = service.saveCharacterType(root, { wrestlerId: 192, type: 1, expectedSha256: locked.sha256 });
console.log('192 saved', savedLocked.type, savedLocked.typeName, 'bytes', fs.statSync(path.join(root, 'Roster', 'CharProfileTable.jsfb')).size);
const c = service.readCharacterType(root, 192);
console.log('192 after', c.type, c.types[c.type], 'hasTypeField', c.hasTypeField);
