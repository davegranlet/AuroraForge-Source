'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  MISSING_DATA_MESSAGE,
  resolveRoot,
  parseConfigIni,
  normalizeLanguage,
  readConfig,
  auditBakemeTree,
} = require('../src/bakeme-tree');
const { buildInstallRoot, buildPluginFolder } = require('./helpers/synthetic');
const { tempDir } = require('./helpers/temp');

function snapshot(root) {
  const out = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const stat = fs.statSync(full);
        const body = fs.readFileSync(full);
        out.set(path.relative(root, full).split(path.sep).join('/'), {
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          sha256: crypto.createHash('sha256').update(body).digest('hex'),
        });
      }
    }
  };
  walk(root);
  return out;
}

test('resolveRoot maps a TCore process directory to the install root', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const resolved = resolveRoot(path.join(root, 'TCore'));
    assert.equal(resolved.mapped, true);
    assert.equal(resolved.reason, 'tcore-parent');
    assert.equal(resolved.root, root);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveRoot leaves a non-TCore directory unchanged', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const resolved = resolveRoot(root);
    assert.equal(resolved.mapped, false);
    assert.equal(resolved.reason, 'not-tcore');
    assert.equal(resolved.root, root);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveRoot refuses TCore without a launcher and refuses reparse points', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    fs.rmSync(path.join(root, 'Tribute.exe'));
    const noLauncher = resolveRoot(path.join(root, 'TCore'));
    assert.equal(noLauncher.mapped, false);
    assert.equal(noLauncher.reason, 'no-launcher');

    const real = buildInstallRoot(path.join(dir, 'real'));
    const linkRoot = path.join(dir, 'linkroot');
    fs.mkdirSync(linkRoot, { recursive: true });
    fs.writeFileSync(path.join(linkRoot, 'Tribute.exe'), 'launcher');
    fs.symlinkSync(path.join(real, 'TCore'), path.join(linkRoot, 'TCore'), 'junction');
    const viaLink = resolveRoot(path.join(linkRoot, 'TCore'));
    assert.equal(viaLink.mapped, false);
    assert.equal(viaLink.reason, 'reparse-point');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('parseConfigIni mirrors TributeSettings.Read', () => {
  const text = [
    '\uFEFF; comment',
    '# another',
    '// slash comment',
    '',
    '[SDB]',
    '  Language = GER  ',
    '[PATHS]',
    'GamePath=C:/game',
    'GamePath=D:/override',
    '[COLORS]',
    'Background=112233',
    '[EMPTY]',
  ].join('\r\n');
  const sections = parseConfigIni(text);
  assert.equal(sections.SDB.Language, 'GER');
  assert.equal(sections.PATHS.GamePath, 'D:/override');
  assert.equal(sections.COLORS.Background, '112233');
  assert.equal(sections.EMPTY, undefined);
});

test('normalizeLanguage accepts the six supported languages and falls back to ENG', () => {
  for (const lang of ['ENG', 'ARA', 'FRA', 'GER', 'ITA', 'SPA']) {
    assert.equal(normalizeLanguage(lang), lang);
  }
  assert.equal(normalizeLanguage('ger'), 'ENG');
  assert.equal(normalizeLanguage(''), 'ENG');
  assert.equal(normalizeLanguage(null), 'ENG');
});

test('readConfig reports the schema and the runtime-absent case', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const config = readConfig(root);
    assert.equal(config.present, true);
    assert.equal(config.language, 'GER');
    assert.equal(config.normalizedLanguage, 'GER');
    assert.equal(config.gamePath, 'C:/game');
    assert.equal(config.savePath, 'C:/save');
    assert.equal(config.cakeviewPath, 'C:/tools/CakeView.exe');
    assert.equal(config.bannerPath, 'C:/banner.png');
    assert.equal(config.labelColor, 12);
    assert.equal(config.colors.Background, '112233');

    const empty = readConfig(dir);
    assert.equal(empty.present, false);
    assert.equal(empty.normalizedLanguage, 'ENG');
    assert.equal(empty.labelColor, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auditBakemeTree validates a synthetic install root', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    buildPluginFolder(path.join(root, 'Plugins', 'Good'));
    buildPluginFolder(path.join(root, 'Plugins', 'Off'), {
      manifest: { name: 'Off', api: 1, assembly: 'Off.dll', entry: 'Off.Entry', enabled: false },
    });
    const report = auditBakemeTree(root);
    assert.equal(report.ok, true);
    assert.equal(report.overlayOk, true);
    assert.equal(report.root.mapped, false);
    assert.equal(report.bakeme.present, true);
    assert.equal(report.bakeme.missingRequired.length, 0);
    assert.equal(report.bakeme.areas.Roster, true);
    assert.equal(report.bakeme.areas.UI, true);
    assert.equal(report.bakeme.areas.Sdb, false);
    assert.equal(report.vanilla.files.length, 7);
    assert.equal(report.vanilla.missing.length, 0);
    assert.equal(report.vanilla.modifiedCount, 0);
    assert.equal(report.config.cakeviewPath, 'C:/tools/CakeView.exe');
    assert.equal(report.plugins.present, true);
    assert.equal(report.plugins.valid, 1);
    assert.equal(report.plugins.skipped, 1);
    assert.equal(report.plugins.invalid, 0);
    assert.deepEqual(report.problems, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auditBakemeTree reports missing required files, missing vanilla and plugin problems', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'), {
      modified: ['VANILLA/Roster/RefereeSelect.jsfb'],
    });
    fs.rmSync(path.join(root, 'BakeMe', 'Roster', 'LocationsData.jsfb'));
    fs.rmSync(path.join(root, 'BACKUP_DATA', 'VANILLA', 'Roster', 'CharProfileTable.jsfb'));
    buildPluginFolder(path.join(root, 'Plugins', 'Bad'), {
      manifest: { name: 'Bad', api: 2, assembly: 'Bad.dll', entry: 'Bad.Entry' },
    });
    const report = auditBakemeTree(root);
    assert.equal(report.ok, false);
    assert.equal(report.overlayOk, false);
    assert.deepEqual(report.bakeme.missingRequired, ['BakeMe/Roster/LocationsData.jsfb']);
    assert.deepEqual(report.vanilla.missing, ['BACKUP_DATA/VANILLA/Roster/CharProfileTable.jsfb']);
    assert.equal(report.vanilla.modifiedCount, 1);
    assert.equal(report.plugins.invalid, 1);
    assert.equal(report.problems.length, 3);
    assert.ok(report.problems.some((p) => p.includes('Dev Kit API 2 is not supported')));
    assert.ok(report.problems.some((p) => p.includes('BakeMe/Roster/LocationsData.jsfb')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auditBakemeTree reports a missing BakeMe tree with the measured message', () => {
  const dir = tempDir();
  try {
    const report = auditBakemeTree(dir);
    assert.equal(report.ok, false);
    assert.equal(report.bakeme.present, false);
    assert.ok(report.problems.includes(MISSING_DATA_MESSAGE));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auditBakemeTree never writes to the tree', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    buildPluginFolder(path.join(root, 'Plugins', 'Good'));
    const before = snapshot(root);
    auditBakemeTree(root);
    auditBakemeTree(path.join(root, 'TCore'));
    const after = snapshot(root);
    assert.deepEqual(after, before);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auditBakemeTree accepts an explicit required-file list', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const report = auditBakemeTree(root, { requiredFiles: ['BakeMe/Arena/ArenaData.jsfb'] });
    assert.equal(report.bakeme.requiredSource, 'option');
    assert.deepEqual(report.bakeme.missingRequired, ['BakeMe/Arena/ArenaData.jsfb']);
    assert.equal(report.ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auditBakemeTree on the real input root (AURORA_ADDONS_INPUT)', { skip: !process.env.AURORA_ADDONS_INPUT }, () => {
  const realRoot = path.join(process.env.AURORA_ADDONS_INPUT, 'TRIBUTE REMASTERED v2.0.0', 'TRIBUTE REMASTERED');
  const report = auditBakemeTree(path.join(realRoot, 'TCore'));
  assert.equal(report.root.mapped, true);
  assert.equal(report.root.resolved, realRoot);
  assert.equal(report.bakeme.present, true);
  assert.ok(report.bakeme.fileCount >= 64, `fileCount=${report.bakeme.fileCount}`);
  assert.equal(report.bakeme.missingRequired.length, 0);
  assert.equal(report.vanilla.files.length, 7);
  assert.equal(report.vanilla.missing.length, 0);
  assert.equal(report.config.present, false);
  assert.equal(report.plugins.present, false);
  assert.equal(report.ok, true);
});
