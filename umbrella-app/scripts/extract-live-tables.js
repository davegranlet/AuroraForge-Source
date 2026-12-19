const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const archive = 'C:/SteamLibrary/steamapps/common/WWE 2K26/bakedfile03.cak';
const APP = 'C:/nt100-codebasemain/umbrella-app';
const outDir = 'D:/WWE2k26-resources/demo/test/Hide/from-game/live-tables';
fs.mkdirSync(outDir, { recursive: true });

const session = reader.openArchive(archive, {});
for (const relative of ['Roster/CharProfileTable.jsfb', 'Roster/RefereeSelect.jsfb', 'Characters/CharacterMapping.jsfb']) {
  const entry = (session.files || []).find((f) => String(f.name || '').toLowerCase() === relative.toLowerCase());
  if (!entry) { console.log('missing', relative); continue; }
  const work = path.join(outDir, relative.replace(/\//g, '_'));
  fs.mkdirSync(work, { recursive: true });
  const requestPath = path.join(work, 'request.json');
  fs.writeFileSync(requestPath, JSON.stringify({
    archivePath: archive,
    oodlePath: APP + '/app/tools/cak-v93/oo2core_9_win64.dll',
    outputRoot: work,
    archiveKey: session.key,
    overwrite: true,
    entries: [{
      id: entry.id, offset: Number(entry.offset), storedSize: entry.storedSize,
      expandedSize: entry.expandedSize, compressed: entry.compressed,
      protected: entry.protected, relativePath: entry.name, chunks: entry.chunks
    }]
  }), 'utf8');
  const run = cp.spawnSync(APP + '/app/tools/cak-helper/AuroraCakHelper.exe', [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const out = path.join(work, ...relative.split('/'));
  if (run.status !== 0 || !fs.existsSync(out)) { console.log(relative, 'helper failed', run.status, String(run.stderr || run.stdout).slice(0, 120)); continue; }
  const b = fs.readFileSync(out);
  console.log(relative, b.length, b.subarray(0, 8).toString('hex'), JSON.stringify(b.subarray(4, 8).toString('latin1')));
}
