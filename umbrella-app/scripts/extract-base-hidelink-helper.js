const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const dir = 'C:/SteamLibrary/steamapps/common/WWE 2K26';
const APP = 'C:/nt100-codebasemain/umbrella-app';
const outDir = 'D:/WWE2k26-resources/demo/test/Hide/from-game/base-helper';
fs.mkdirSync(outDir, { recursive: true });

for (const name of ['bakedfile01.cak', 'bakedfile03.cak']) {
  const archive = path.join(dir, name);
  const session = reader.openArchive(archive, {});
  const entry = (session.files || []).find((f) => /Hide\/HideCtrlData\.hidelink\.jsfb$/i.test(String(f.name || '')));
  if (!entry) { console.log(name, 'no entry'); continue; }

  const work = path.join(outDir, name.replace(/\.cak$/i, ''));
  fs.mkdirSync(work, { recursive: true });
  const requestPath = path.join(work, 'request.json');
  fs.writeFileSync(requestPath, JSON.stringify({
    archivePath: archive,
    oodlePath: APP + '/app/tools/cak-v93/oo2core_9_win64.dll',
    outputRoot: work,
    archiveKey: session.key,
    overwrite: true,
    entries: [{
      id: entry.id,
      offset: Number(entry.offset),
      storedSize: entry.storedSize,
      expandedSize: entry.expandedSize,
      compressed: entry.compressed,
      protected: entry.protected,
      relativePath: entry.name,
      chunks: entry.chunks
    }]
  }), 'utf8');

  const run = cp.spawnSync(APP + '/app/tools/cak-helper/AuroraCakHelper.exe', [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const out = path.join(work, ...entry.name.split('/'));
  if (run.status !== 0 || !fs.existsSync(out)) {
    console.log(name, 'helper failed', run.status, String(run.stderr || run.stdout || '').slice(0, 160));
    continue;
  }
  const b = fs.readFileSync(out);
  console.log(name, '->', b.length, crypto.createHash('sha256').update(b).digest('hex').toUpperCase(),
    [...b.subarray(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join(' '),
    JSON.stringify(b.subarray(4, 8).toString('latin1')));
}
