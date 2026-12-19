'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  parseJsonLenient,
  probeDotNetAssembly,
  resolveInside,
  validatePluginFolder,
  validatePluginCatalog,
} = require('../src/tribute-plugin-manifest');
const { buildPluginFolder } = require('./helpers/synthetic');
const { buildPe } = require('./helpers/pe-builder');
const { tempDir } = require('./helpers/temp');

function makePlugin(dir, options = {}) {
  buildPluginFolder(dir, options);
  return validatePluginFolder(dir, { checkEntry: options.checkEntry !== false });
}

test('parseJsonLenient handles comments, trailing commas and BOM', () => {
  const text = '\uFEFF{\n // c\n "name": "a//b", /* block */ "api": 1,\n}';
  const parsed = parseJsonLenient(text);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, { name: 'a//b', api: 1 });
  assert.equal(parseJsonLenient('{').ok, false);
});

test('valid plugin with a metadata entry passes', () => {
  const dir = tempDir();
  try {
    const folder = path.join(dir, 'Plugins', 'Good');
    const result = makePlugin(folder);
    assert.equal(result.status, 'valid');
    assert.equal(result.entryCheck, 'present');
    assert.equal(result.referencesDevKit, true);
    assert.equal(result.problem, null);
    assert.deepEqual(result.problems, []);
    assert.equal(result.manifest.name, 'Test Plugin');
    assert.equal(result.manifest.enabled, null);
    assert.equal(result.resolvedAssembly, path.join(folder, 'TestPlugin.dll'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('lenient manifest keys: comments, trailing commas, BOM, case-insensitive', () => {
  const dir = tempDir();
  try {
    const folder = path.join(dir, 'Plugins', 'Mixed');
    const raw = '\uFEFF{\n // comment\n "ID": "x",\n "NAME": "Test Plugin",\n "Api": 1,\n "ASSEMBLY": "TestPlugin.dll",\n "Entry": "TestPlugin.Entry",\n}\n';
    const result = makePlugin(folder, { manifestRaw: raw });
    assert.equal(result.status, 'valid');
    assert.equal(result.manifest.name, 'Test Plugin');
    assert.equal(result.manifest.api, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('enabled:false skips silently, even with an unsupported api', () => {
  const dir = tempDir();
  try {
    const result = makePlugin(path.join(dir, 'Plugins', 'Off'), {
      manifest: { name: 'Off', api: 9, assembly: 'Off.dll', entry: 'Off.Entry', enabled: false },
    });
    assert.equal(result.status, 'skipped');
    assert.deepEqual(result.problems, []);
    assert.equal(result.manifest.enabled, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('unsupported api values are reported with the measured message', () => {
  const dir = tempDir();
  try {
    for (const api of [0, 2, 7]) {
      const result = makePlugin(path.join(dir, `Plugins${api}`), {
        manifest: { name: 'Test Plugin', api, assembly: 'TestPlugin.dll', entry: 'TestPlugin.Entry' },
      });
      assert.equal(result.status, 'invalid');
      assert.equal(
        result.problem,
        `Test Plugin: Dev Kit API ${api} is not supported. This Tribute speaks API 1.`,
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('api and enabled must have the measured JSON types', () => {
  const dir = tempDir();
  try {
    const stringApi = makePlugin(path.join(dir, 'A'), {
      manifest: { name: 'Test Plugin', api: 1, assembly: 'TestPlugin.dll', entry: 'TestPlugin.Entry' },
      manifestRaw: '{"name":"Test Plugin","api":"1","assembly":"TestPlugin.dll","entry":"TestPlugin.Entry"}',
    });
    assert.equal(stringApi.status, 'unreadable');
    assert.ok(stringApi.problem.endsWith('api must be an integer.'));

    const floatApi = makePlugin(path.join(dir, 'B'), {
      manifestRaw: '{"name":"Test Plugin","api":1.0,"assembly":"TestPlugin.dll","entry":"TestPlugin.Entry"}',
    });
    assert.equal(floatApi.status, 'unreadable');

    const stringEnabled = makePlugin(path.join(dir, 'C'), {
      manifestRaw: '{"name":"Test Plugin","api":1,"enabled":"false","assembly":"TestPlugin.dll","entry":"TestPlugin.Entry"}',
    });
    assert.equal(stringEnabled.status, 'unreadable');
    assert.ok(stringEnabled.problem.endsWith('enabled must be true or false.'));

    const nullEnabled = makePlugin(path.join(dir, 'D'), {
      manifestRaw: '{"name":"Test Plugin","api":1,"enabled":null,"assembly":"TestPlugin.dll","entry":"TestPlugin.Entry"}',
    });
    assert.equal(nullEnabled.status, 'valid');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('blank assembly or entry is reported', () => {
  const dir = tempDir();
  try {
    const noAssembly = makePlugin(path.join(dir, 'A'), {
      manifest: { name: 'Test Plugin', api: 1, assembly: '  ', entry: 'TestPlugin.Entry' },
    });
    assert.equal(noAssembly.status, 'invalid');
    assert.equal(noAssembly.problem, 'Test Plugin: plugin.json needs assembly and entry.');
    const noEntry = makePlugin(path.join(dir, 'B'), {
      manifest: { name: 'Test Plugin', api: 1, assembly: 'TestPlugin.dll', entry: '' },
    });
    assert.equal(noEntry.problem, 'Test Plugin: plugin.json needs assembly and entry.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('assembly must stay inside the plugin folder', () => {
  const dir = tempDir();
  try {
    const root = path.join(dir, 'install');
    const folder = path.join(root, 'Plugins', 'P');
    buildPluginFolder(folder);
    fs.writeFileSync(path.join(root, 'Outside.dll'), 'outside');
    const inside = validatePluginFolder(folder, { hostAssemblyPaths: [] });
    assert.equal(inside.status, 'valid');

    const escape = makePlugin(folder, {
      manifest: { name: 'Test Plugin', api: 1, assembly: '../../Outside.dll', entry: 'TestPlugin.Entry' },
    });
    assert.equal(escape.status, 'invalid');
    assert.equal(escape.problem, 'Test Plugin: assembly must be a file inside the plugin folder.');

    const absolute = makePlugin(folder, {
      manifest: { name: 'Test Plugin', api: 1, assembly: 'C:/Windows/System32/kernel32.dll', entry: 'TestPlugin.Entry' },
    });
    assert.equal(absolute.problem, 'Test Plugin: assembly must be a file inside the plugin folder.');

    const unc = makePlugin(folder, {
      manifest: { name: 'Test Plugin', api: 1, assembly: '\\\\server\\share\\x.dll', entry: 'TestPlugin.Entry' },
    });
    assert.equal(unc.problem, 'Test Plugin: assembly must be a file inside the plugin folder.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('missing assembly file is reported by file name', () => {
  const dir = tempDir();
  try {
    const result = makePlugin(path.join(dir, 'P'), {
      manifest: { name: 'Test Plugin', api: 1, assembly: 'Missing.dll', entry: 'TestPlugin.Entry' },
    });
    assert.equal(result.status, 'invalid');
    assert.equal(result.problem, 'Test Plugin: Missing.dll was not found.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('entry type absent from the assembly metadata is reported', () => {
  const dir = tempDir();
  try {
    const result = makePlugin(path.join(dir, 'P'), {
      entry: 'TestPlugin.Absent',
    });
    assert.equal(result.status, 'invalid');
    assert.equal(result.entryCheck, 'absent');
    assert.equal(result.problem, 'Test Plugin: entry TestPlugin.Absent is not an ITributePlugin.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('non-.NET and unreadable assemblies are reported', () => {
  const dir = tempDir();
  try {
    const text = makePlugin(path.join(dir, 'Text'), { assemblyRaw: 'not a PE' });
    assert.equal(text.status, 'invalid');
    assert.ok(text.problem.includes('could not be read as a .NET assembly'));

    const native = makePlugin(path.join(dir, 'Native'), { assemblyRaw: buildPe({ managed: false }) });
    assert.equal(native.status, 'invalid');
    assert.ok(native.problem.includes('is not a .NET assembly.'));

    const dirCase = path.join(dir, 'Dir');
    buildPluginFolder(dirCase);
    fs.rmSync(path.join(dirCase, 'TestPlugin.dll'));
    fs.mkdirSync(path.join(dirCase, 'TestPlugin.dll'));
    const dirResult = validatePluginFolder(dirCase, { checkEntry: true });
    assert.equal(dirResult.status, 'invalid');
    assert.equal(dirResult.problem, 'Test Plugin: TestPlugin.dll was not found.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the host assembly itself is refused even when named like a plugin', () => {
  const dir = tempDir();
  try {
    const folder = path.join(dir, 'P');
    buildPluginFolder(folder);
    const result = validatePluginFolder(folder, {
      hostAssemblyPaths: [path.join(folder, 'TestPlugin.dll')],
    });
    assert.equal(result.status, 'invalid');
    assert.equal(result.hostAssembly, true);
    assert.equal(result.problem, 'Test Plugin: assembly must be a file inside the plugin folder.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkEntry:false skips the metadata probe', () => {
  const dir = tempDir();
  try {
    const result = makePlugin(path.join(dir, 'P'), { entry: 'TestPlugin.Absent', checkEntry: false });
    assert.equal(result.status, 'valid');
    assert.equal(result.entryCheck, 'skipped');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('missing manifest, empty document and unreadable JSON are reported', () => {
  const dir = tempDir();
  try {
    const empty = path.join(dir, 'Empty');
    fs.mkdirSync(empty);
    const missing = validatePluginFolder(empty);
    assert.equal(missing.status, 'missing-manifest');
    assert.equal(missing.problem, 'Empty has no plugin.json.');

    const nullDoc = makePlugin(path.join(dir, 'Null'), { manifestRaw: 'null' });
    assert.equal(nullDoc.status, 'empty');
    assert.equal(nullDoc.problem, 'Null: plugin.json is empty.');

    const bad = makePlugin(path.join(dir, 'Bad'), { manifestRaw: '{' });
    assert.equal(bad.status, 'unreadable');
    assert.ok(bad.problem.startsWith('Bad: plugin.json could not be read.'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveInside rejects rooted and escaping paths', () => {
  const dir = tempDir();
  try {
    const pluginDir = path.join(dir, 'Plugins', 'P');
    fs.mkdirSync(pluginDir, { recursive: true });
    assert.equal(resolveInside(pluginDir, 'a.dll'), path.join(pluginDir, 'a.dll'));
    assert.equal(resolveInside(pluginDir, 'sub/a.dll'), path.join(pluginDir, 'sub', 'a.dll'));
    assert.equal(resolveInside(pluginDir, '../a.dll'), null);
    assert.equal(resolveInside(pluginDir, 'C:/x/a.dll'), null);
    assert.equal(resolveInside(pluginDir, '\\\\server\\share\\a.dll'), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validatePluginCatalog orders folders OrdinalIgnoreCase and reports problems', () => {
  const dir = tempDir();
  try {
    const plugins = path.join(dir, 'Plugins');
    buildPluginFolder(path.join(plugins, 'zeta'));
    buildPluginFolder(path.join(plugins, 'Alpha'));
    buildPluginFolder(path.join(plugins, 'beta'));
    fs.mkdirSync(path.join(plugins, 'NoManifest'));
    const result = validatePluginCatalog(plugins, { hostAssemblyPaths: [] });
    assert.equal(result.present, true);
    assert.deepEqual(result.folders.map((f) => f.folderName), ['Alpha', 'beta', 'NoManifest', 'zeta']);
    assert.equal(result.valid, 3);
    assert.equal(result.invalid, 1);
    assert.deepEqual(result.problems, ['NoManifest has no plugin.json.']);

    const missing = validatePluginCatalog(path.join(dir, 'Absent'));
    assert.equal(missing.present, false);
    assert.deepEqual(missing.problems, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('probeDotNetAssembly finds simple and fully qualified names in a synthetic heap', () => {
  const dir = tempDir();
  try {
    const file = path.join(dir, 'Synthetic.dll');
    fs.writeFileSync(file, buildPe({ strings: ['Tribute.DevKit', 'ITributePlugin', 'MyPlugin.Entry'] }));
    const present = probeDotNetAssembly(file, 'MyPlugin.Entry');
    assert.equal(present.isManaged, true);
    assert.equal(present.entryPresent, true);
    assert.equal(present.referencesDevKit, true);
    const absent = probeDotNetAssembly(file, 'MyPlugin.Missing');
    assert.equal(absent.entryPresent, false);
    const missingSimple = probeDotNetAssembly(file, 'X');
    assert.equal(missingSimple.entryPresent, false);
    fs.writeFileSync(file, 'text');
    const text = probeDotNetAssembly(file, 'X');
    assert.equal(text.isPe, false);
    assert.ok(text.error.includes('not a PE image'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('probeDotNetAssembly on the real DevKit assembly (AURORA_ADDONS_INPUT)', { skip: !process.env.AURORA_ADDONS_INPUT }, () => {
  const devkit = path.join(
    process.env.AURORA_ADDONS_INPUT,
    'TRIBUTE REMASTERED v2.0.0',
    'TRIBUTE REMASTERED',
    'TCore',
    'Tribute.DevKit.dll',
  );
  const result = probeDotNetAssembly(devkit, 'Tribute.DevKit.ITributePlugin');
  assert.equal(result.isManaged, true);
  assert.equal(result.entryPresent, true);
  assert.equal(result.referencesDevKit, true);
  const absent = probeDotNetAssembly(devkit, 'Tribute.DevKit.NoSuchType');
  assert.equal(absent.entryPresent, false);
});
