const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const dir = 'C:/SteamLibrary/steamapps/common/WWE 2K26';
const outDir = 'D:/WWE2k26-resources/demo/test/Hide/from-game/base';
fs.mkdirSync(outDir, { recursive: true });

for (const name of ['bakedfile01.cak', 'bakedfile03.cak']) {
  const session = reader.openArchive(path.join(dir, name), {});
  const entry = (session.files || []).find((f) => /Hide\/HideCtrlData\.hidelink\.jsfb$/i.test(String(f.name || '')));
  if (!entry) { console.log(name, 'no entry'); continue; }
  const out = path.join(outDir, name.replace(/\.cak$/i, '') + '-HideCtrlData.hidelink.jsfb');
  const fd = fs.openSync(path.join(dir, name), 'r');
  const buffer = Buffer.alloc(Number(entry.storedSize));
  fs.readSync(fd, buffer, 0, buffer.length, Number(entry.offset));
  fs.closeSync(fd);
  fs.writeFileSync(out, buffer);
  console.log(name, '->', path.basename(out), buffer.length,
    crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase(),
    [...buffer.subarray(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join(' '));
}
