const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const archive = 'C:/SteamLibrary/steamapps/common/WWE 2K26/bakedfile02.cak';
const APP = 'C:/nt100-codebasemain/umbrella-app';
const relative = 'Roster/CharProfileTable.jsfb';
const outDir = 'D:/WWE2k26-resources/demo/test/Hide/from-game/live-profile';
fs.mkdirSync(outDir, { recursive: true });

const session = reader.openArchive(archive, {});
const entry = (session.files || []).find((f) => String(f.name || '').toLowerCase() === relative.toLowerCase());
const requestPath = path.join(outDir, 'request.json');
fs.writeFileSync(requestPath, JSON.stringify({
  archivePath: archive,
  oodlePath: APP + '/app/tools/cak-v93/oo2core_9_win64.dll',
  outputRoot: outDir,
  archiveKey: session.key,
  overwrite: true,
  entries: [{
    id: entry.id, offset: Number(entry.offset), storedSize: entry.storedSize,
    expandedSize: entry.expandedSize, compressed: entry.compressed,
    protected: entry.protected, relativePath: entry.name, chunks: entry.chunks
  }]
}), 'utf8');
const run = cp.spawnSync(APP + '/app/tools/cak-helper/AuroraCakHelper.exe', [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
const out = path.join(outDir, ...relative.split('/'));
if (run.status !== 0 || !fs.existsSync(out)) { console.log('helper failed', run.status, String(run.stderr || run.stdout).slice(0, 200)); process.exit(1); }
const b = fs.readFileSync(out);
console.log('extracted', b.length, b.subarray(0, 8).toString('hex'), JSON.stringify(b.subarray(4, 8).toString('latin1')));

const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);
const root = T(lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(f0.at + u32(f0.at));
const vec = t0 ? (t0.fields[0].at + u32(t0.fields[0].at)) : (f0.at + u32(f0.at));
const n = u32(vec);
console.log('rows', n);
const dist = new Map();
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(at + u32(at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!idf || !pf) continue;
  const id = read(idf);
  const sub = T(pf.at + u32(pf.at));
  if (!sub) continue;
  const tf = sub.fields.find((f) => f.field === 1 && f.size === 1);
  if (!tf) continue;
  const t = read(tf);
  dist.set(t, (dist.get(t) || 0) + 1);
  if ([489, 273, 100].includes(id)) console.log('id', id, 'live type', t);
}
console.log('live type distribution', JSON.stringify([...dist.entries()].sort((x, y) => x[0] - y[0])));
