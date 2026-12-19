const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const rp = require('C:/nt100-codebasemain/umbrella-app/electron/archive-repackager');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const src = 'D:/WWE2k26-resources/demo/test/Hide/HideCtrlData.hidelink.jsfb';
const workspace = 'C:/mods-2k26/ModsGoHere';
const hideDest = path.join(workspace, 'Hide', 'HideCtrlData.hidelink.jsfb');
const buildDir = 'C:/mods-2k26/Builds';
const outCak = path.join(buildDir, 'ModsGoHere.cak');

fs.mkdirSync(path.dirname(hideDest), { recursive: true });
fs.mkdirSync(buildDir, { recursive: true });
fs.copyFileSync(src, hideDest);
const hb = fs.readFileSync(hideDest);
console.log('staged', hideDest, hb.length, crypto.createHash('sha256').update(hb).digest('hex').toUpperCase());

const built = rp.buildCak(workspace, outCak, {});
const cb = fs.readFileSync(outCak);
console.log('built', outCak, cb.length, crypto.createHash('sha256').update(cb).digest('hex').toUpperCase());

const session = reader.openArchive(outCak, {});
const entry = session.files.find((f) => /Hide\/HideCtrlData\.hidelink\.jsfb$/i.test(String(f.name || '')));
console.log('cak contains hide entry:', Boolean(entry), entry ? JSON.stringify({ expandedSize: entry.expandedSize, storedSize: entry.storedSize, compressed: entry.compressed, protected: entry.protected }) : '');
console.log('cak file count', session.files.length);
