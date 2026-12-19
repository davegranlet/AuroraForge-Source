const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const dir = 'C:/SteamLibrary/steamapps/common/WWE 2K26';
const APP = 'C:/nt100-codebasemain/umbrella-app';
const outDir = 'D:/WWE2k26-resources/demo/test/Hide/from-game/fresh';
fs.mkdirSync(outDir, { recursive: true });

// 1. fresh extraction of the base entry from the mount-order winner
const archive = path.join(dir, 'bakedfile03.cak');
const session = reader.openArchive(archive, {});
const entry = (session.files || []).find((f) => /Hide\/HideCtrlData\.hidelink\.jsfb$/i.test(String(f.name || '')));

const work = path.join(outDir, 'extract');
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
const fresh = path.join(work, ...entry.name.split('/'));
console.log('helper status', run.status, 'exists', fs.existsSync(fresh));
if (!fs.existsSync(fresh)) { console.log(String(run.stderr || run.stdout).slice(0, 300)); process.exit(1); }

const buf = fs.readFileSync(fresh);
console.log('fresh bytes', buf.length, crypto.createHash('sha256').update(buf).digest('hex').toUpperCase(), buf.subarray(0, 8).toString('hex'));

// 2. try the fixed v9.9 stream on it, both rotations
const KEY = Buffer.from('G7MGM-k_BB-iw4Y%ftP%2Rg2;-Rrp[RK', 'ascii');
const SIGMA = Buffer.from('a_42W0*X{W1+@N%x', 'ascii');
const NONCE = Buffer.concat([Buffer.alloc(4), Buffer.from('hrA*WPe$', 'ascii')]);
const u32 = (v) => v >>> 0;
const rol = (v, n) => u32((v << n) | (v >>> (32 - n)));
function block(counter) {
  const st = new Uint32Array(16);
  for (let i = 0; i < 4; i += 1) st[i] = SIGMA.readUInt32LE(i * 4);
  for (let i = 0; i < 8; i += 1) st[4 + i] = KEY.readUInt32LE(i * 4);
  st[12] = counter >>> 0;
  for (let i = 0; i < 3; i += 1) st[13 + i] = NONCE.readUInt32LE(i * 4);
  const w = Uint32Array.from(st);
  const q = (a, b, c, d) => { w[a] = w[a] + w[b] | 0; w[d] = rol(w[d] ^ w[a], 16); w[c] = w[c] + w[d] | 0; w[b] = rol(w[b] ^ w[c], 12); w[a] = w[a] + w[b] | 0; w[d] = rol(w[d] ^ w[a], 8); w[c] = w[c] + w[d] | 0; w[b] = rol(w[b] ^ w[c], 7); };
  for (let r = 0; r < 10; r += 1) { q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15); q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14); }
  const out = Buffer.alloc(64);
  for (let i = 0; i < 16; i += 1) out.writeUInt32LE(u32(w[i] + st[i]), i * 4);
  return out;
}
function xor(buf) { const out = Buffer.from(buf); for (let off = 0; off < out.length; off += 64) { const b = block(off / 64); for (let i = 0; i < Math.min(64, out.length - off); i += 1) out[off + i] ^= b[i]; } return out; }

for (const [label, candidate] of [['raw', buf], ['xor', xor(buf)]]) {
  console.log(label, candidate.subarray(0, 8).toString('hex'), JSON.stringify(candidate.subarray(4, 8).toString('latin1')));
}
