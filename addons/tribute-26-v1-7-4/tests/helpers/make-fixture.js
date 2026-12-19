'use strict';

// Synthetic fixtures for the BakeMe pipeline tests. Nothing here is taken
// from the read-only input set: every byte is generated locally.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

// The seven vanilla baseline files measured in the reference tree
// (SPEC §3.2 / RECON §2). Presence is the completeness contract.
const VANILLA_FILES = [
  'Characters/CharacterMapping.jsfb',
  'Characters/CostumesTable.jsfb',
  'MoveData/CAMMoveData.jsfb',
  'Roster/CharMoveSetDataTable.jsfb',
  'Roster/CharProfileTable.jsfb',
  'Roster/LocationsData.jsfb',
  'Roster/RefereeSelect.jsfb',
];

const BAKEME_EXTRA = [
  'Entrances/EntranceListData.jsfb',
  'Sdb/ENG.sdb',
];

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex').toUpperCase();
}

// Minimal structurally valid JSFB, built by hand for the tests:
//   0  u32 root table offset
//   4  4-byte identifier
//   8  vtable: u16 vsize, u16 osize, u16 field0 offset
//   16 root table: i32 soff, u32 uoffset to the vector
//   24 vector: u32 count + count u32 slots
//   then one 8-byte record table per slot, sharing the same vtable.
function makeJsfb(ident = 'Test', records = 1) {
  const safeIdent = ident.padEnd(4, '_').slice(0, 4);
  const vectorOffset = 24;
  const slotsOffset = vectorOffset + 4;
  const recordsOffset = slotsOffset + records * 4;
  const length = recordsOffset + records * 8;
  const buffer = Buffer.alloc(length);
  buffer.writeUInt32LE(16, 0);
  buffer.write(safeIdent, 4, 'ascii');
  buffer.writeUInt16LE(6, 8);
  buffer.writeUInt16LE(8, 10);
  buffer.writeUInt16LE(4, 12);
  buffer.writeInt32LE(16 - 8, 16);
  buffer.writeUInt32LE(vectorOffset - 20, 20);
  buffer.writeUInt32LE(records, vectorOffset);
  for (let i = 0; i < records; i += 1) {
    const slot = slotsOffset + i * 4;
    const recordOffset = recordsOffset + i * 8;
    buffer.writeUInt32LE(recordOffset - slot, slot);
    buffer.writeInt32LE(recordOffset - 8, recordOffset);
  }
  return buffer;
}

function makeCorruptJsfb() {
  const buffer = Buffer.alloc(16);
  buffer.writeUInt32LE(0xffffffff, 0);
  buffer.write('Test', 4, 'ascii');
  return buffer;
}

function jsfbFor(rel, seed) {
  // Different record counts per file keep the bytes distinct and valid.
  const count = 1 + (seed % 7);
  return makeJsfb('Test', count);
}

function makeHostRoot(dir, options = {}) {
  const root = path.resolve(dir);
  const bakeMe = path.join(root, 'BakeMe');
  const vanilla = path.join(root, 'BACKUP_DATA', 'VANILLA');
  let seed = 0;
  for (const rel of VANILLA_FILES) {
    const vanillaData = rel.endsWith('.jsfb') ? jsfbFor(`vanilla:${rel}`, seed + 1000) : `vanilla:${rel}`;
    writeFile(path.join(vanilla, ...rel.split('/')), vanillaData);
    writeFile(path.join(bakeMe, ...rel.split('/')), jsfbFor(rel, seed++));
  }
  for (const rel of BAKEME_EXTRA) {
    writeFile(path.join(bakeMe, ...rel.split('/')), rel.endsWith('.jsfb') ? jsfbFor(rel, seed++) : `bakeMe:${rel}`);
  }
  if (options.config !== null) {
    writeFile(path.join(root, 'Config.ini'), options.config || DEFAULT_CONFIG);
  }
  if (options.backups) {
    for (const number of options.backups) {
      writeFile(path.join(root, `BACKUP_${String(number).padStart(2, '0')}.dat`), `backup:${number}`);
    }
  }
  return { root, bakeMe, vanilla, config: path.join(root, 'Config.ini') };
}

const DEFAULT_CONFIG = [
  '; synthetic Config.ini',
  '[PATHS]',
  'GamePath=C:\\\\Synthetic\\\\Game',
  'SavePath=C:\\\\Synthetic\\\\Save',
  'CakeviewPath=C:\\\\Synthetic\\\\CakeView.exe',
  '',
  '[SDB]',
  'Language=ENG',
  'BannerImageID=1',
  '',
  '[CUSTOM]',
  'CustomBannerImagePath=C:\\\\Synthetic\\\\banner.png',
  '',
  '[LABELS]',
  'LabelColor=FF00AA80',
  '',
  '[UNMEASURED]',
  'KeepMe=preserved',
].join('\n');

function makeOverlay(dir, rels = VANILLA_FILES, seedBase = 100) {
  const root = path.resolve(dir);
  const written = [];
  let seed = seedBase;
  for (const rel of rels) {
    const data = rel.endsWith('.jsfb') ? jsfbFor(rel, seed++) : `overlay:${rel}`;
    writeFile(path.join(root, ...rel.split('/')), data);
    written.push(rel);
  }
  return { root, files: written };
}

function makeTargetTree(dir) {
  const root = path.resolve(dir);
  let seed = 2000;
  for (const rel of VANILLA_FILES) {
    writeFile(path.join(root, ...rel.split('/')), jsfbFor(`target:${rel}`, seed++));
  }
  return { root };
}

function snapshotTree(dir) {
  const root = path.resolve(dir);
  const snapshot = {};
  const walk = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childAbs = path.join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isFile()) snapshot[childRel] = sha256(fs.readFileSync(childAbs));
      else if (entry.isDirectory()) walk(childAbs, childRel);
    }
  };
  walk(root, '');
  return snapshot;
}

module.exports = {
  VANILLA_FILES,
  BAKEME_EXTRA,
  DEFAULT_CONFIG,
  tmpDir,
  writeFile,
  sha256,
  makeJsfb,
  makeCorruptJsfb,
  makeHostRoot,
  makeOverlay,
  makeTargetTree,
  snapshotTree,
};
