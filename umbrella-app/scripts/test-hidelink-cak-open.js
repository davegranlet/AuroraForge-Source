const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const APP = 'C:/nt100-codebasemain/umbrella-app';
const reader = require(APP + '/electron/cak-reader');
const cak = 'C:/SteamLibrary/steamapps/common/WWE 2K26/mods/unlock_everything.cak';
const relative = 'Hide/HideCtrlData.hidelink.jsfb';
const outDir = 'D:/WWE2k26-resources/demo/test/Hide/rebuild/handler-test';
fs.mkdirSync(outDir, { recursive: true });

const session = reader.openArchive(cak, {});
console.log('session files', session.files.length, 'key?', Boolean(session.key));
const entry = session.files.find((f) => String(f.name || '').toLowerCase() === relative.toLowerCase());
console.log('entry', JSON.stringify({ id: entry.id, offset: String(entry.offset), storedSize: entry.storedSize, expandedSize: entry.expandedSize, compressed: entry.compressed, protected: entry.protected, chunks: entry.chunks && entry.chunks.length }));

const requestPath = path.join(outDir, 'request.json');
fs.writeFileSync(requestPath, JSON.stringify({
  archivePath: path.resolve(cak),
  oodlePath: APP + '/app/tools/cak-v93/oo2core_9_win64.dll',
  outputRoot: outDir,
  archiveKey: session.key,
  overwrite: false,
  entries: [{ id: entry.id, offset: Number(entry.offset), storedSize: entry.storedSize, expandedSize: entry.expandedSize, compressed: entry.compressed, protected: entry.protected, relativePath: entry.name, chunks: entry.chunks }]
}));

const run = cp.spawnSync(APP + '/app/tools/cak-helper/AuroraCakHelper.exe', [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
console.log('helper status', run.status, 'stderr', String(run.stderr || '').slice(0, 200));

const out = path.join(outDir, ...relative.split('/'));
if (fs.existsSync(out)) {
  const b = fs.readFileSync(out);
  console.log('output', b.length, crypto.createHash('sha256').update(b).digest('hex').toUpperCase(), [...b.subarray(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join(' '));
} else console.log('no output file');
