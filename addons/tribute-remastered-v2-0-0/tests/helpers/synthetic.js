'use strict';

// Synthetic install/plugin trees for tests. Everything is generated from text
// at test time under the OS temp directory; no binary or asset is committed.

const fs = require('node:fs');
const path = require('node:path');
const { buildPe } = require('./pe-builder');

const VANILLA_REL = [
  'VANILLA/Characters/CharacterMapping.jsfb',
  'VANILLA/Characters/CostumesTable.jsfb',
  'VANILLA/Roster/CharProfileTable.jsfb',
  'VANILLA/Roster/RefereeSelect.jsfb',
  'VANILLA/Roster/CharMoveSetDataTable.jsfb',
  'VANILLA/Roster/LocationsData.jsfb',
  'VANILLA/MoveData/CAMMoveData.jsfb',
];

function writeFile(relRoot, relPath, content = 'x') {
  const target = path.join(relRoot, ...relPath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

function writeJson(relRoot, relPath, value) {
  return writeFile(relRoot, relPath, `${JSON.stringify(value, null, 2)}\n`);
}

// Builds a minimal install root. Options:
//   withBakeme   - create the two measured required files plus one extra
//   withVanilla  - create all seven pristine files (modified: ['Rel/Path'])
//   withConfig   - write Config.ini
//   tcoreFiles   - write TCore/Tribute.exe and TCore/Tribute.DevKit.dll
function buildInstallRoot(dir, options = {}) {
  fs.mkdirSync(dir, { recursive: true });
  writeFile(dir, 'Tribute.exe', 'launcher');
  if (options.tcoreFiles !== false) {
    writeFile(dir, 'TCore/Tribute.exe', 'apphost');
    writeFile(dir, 'TCore/Tribute.DevKit.dll', 'devkit');
  }
  if (options.withBakeme !== false) {
    writeFile(dir, 'BakeMe/Roster/CharProfileTable.jsfb', 'charprofile');
    writeFile(dir, 'BakeMe/Roster/LocationsData.jsfb', 'locations');
    writeFile(dir, 'BakeMe/UI/Assets/Roster/TypeA/ui.bin', 'ui');
  }
  if (options.withVanilla !== false) {
    for (const rel of VANILLA_REL) {
      // The pristine copy is always 'vanilla'; `modified` marks the BakeMe
      // counterpart as edited, which is the state "restore vanilla" fixes.
      const bakeMeModified = options.modified && options.modified.includes(rel);
      writeFile(dir, `BACKUP_DATA/${rel}`, 'vanilla');
      if (options.bakemeMatchesVanilla !== false) {
        const sub = rel.replace(/^VANILLA\//, '');
        writeFile(dir, `BakeMe/${sub}`, bakeMeModified ? 'modified' : 'vanilla');
      }
    }
  }
  if (options.withConfig !== false) {
    writeFile(
      dir,
      'Config.ini',
      [
        '[SDB]',
        'Language=GER',
        '[PATHS]',
        'GamePath=C:/game',
        'SavePath=C:/save',
        'CakeviewPath=C:/tools/CakeView.exe',
        '[CUSTOM]',
        'CustomBannerImagePath=C:/banner.png',
        '[LABELS]',
        'LabelColor=12',
        '[COLORS]',
        'Background=112233',
        '',
      ].join('\n'),
    );
  }
  return dir;
}

// Writes one plugin folder. manifest defaults to a valid manifest; pass
// `manifestRaw` to control the exact plugin.json bytes (for malformed cases).
function buildPluginFolder(dir, options = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const manifest = options.manifest || {
    id: 'test.plugin',
    name: 'Test Plugin',
    version: '1.0.0',
    api: 1,
    assembly: options.assemblyName || 'TestPlugin.dll',
    entry: options.entry || 'TestPlugin.Entry',
  };
  if (options.manifestRaw !== undefined) {
    fs.writeFileSync(path.join(dir, 'plugin.json'), options.manifestRaw);
  } else {
    writeJson(dir, 'plugin.json', manifest);
  }
  if (options.assembly !== false) {
    const raw = options.assemblyRaw !== undefined
      ? options.assemblyRaw
      : buildPe({ strings: options.strings || ['TestPlugin.Entry', 'ITributePlugin'] });
    fs.writeFileSync(path.join(dir, options.assemblyName || 'TestPlugin.dll'), raw);
  }
  return dir;
}

module.exports = { VANILLA_REL, buildInstallRoot, buildPluginFolder, writeFile, writeJson };
