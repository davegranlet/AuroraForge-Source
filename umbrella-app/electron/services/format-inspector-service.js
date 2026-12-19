'use strict';

// Read-only format inspector.
//
// One entry point for every format Aurora can currently describe. It detects the
// format, routes to the matching reader, and returns that reader's report
// unchanged. It never writes and never guesses a schema: a format with no proven
// reader reports the detection result and says so.

const fs = require('fs');
const path = require('path');

const MAX_BYTES = 256 * 1024 * 1024;

function createFormatInspectorService(options = {}) {
  const appRoot = path.resolve(options.appRoot || path.join(__dirname, '..', '..', 'app'));
  const bundledToolPath = options.bundledToolPath || ((...parts) => path.join(appRoot, 'tools', ...parts));

  function firstExisting(candidates) {
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      path.join(appRoot, '..', '..', 'animation', 'tools'),
      bundledToolPath('entry-studio', 'tools'),
      bundledToolPath('sl', 'animation', 'tools')
    ]);
  }

  const cache = new Map();
  function tool(relative) {
    if (cache.has(relative)) return cache.get(relative);
    const resolved = path.join(toolsDir(), relative);
    if (!fs.existsSync(resolved)) throw new Error(`Reader for ${relative} is not available in this build.`);
    const loaded = require(resolved);
    cache.set(relative, loaded);
    return loaded;
  }

  // Each entry maps a detected format to the reader that can describe it.
  function readerFor(format) {
    switch (format) {
      case 'pck': return { name: 'Wwise AKPK inventory', read: (file) => tool('build-music-pck.js').inspectAkpkFile(file) };
      case 'inst': return { name: 'Audience .inst chunk table', read: (file) => tool(path.join('aurora-formats', 'inst.js')).inspect(fs.readFileSync(file), { filename: file }) };
      case 'ycl': return { name: 'YCL chunk table', read: (file) => tool('ycl-inspect.js').inspectFile(file) };
      case 'moveset25': return { name: 'Moveset25 static structure', read: (file) => tool('moveset25-inspect.js').inspect(file) };
      case 'propsprofile': return { name: 'Prop profile and placement', read: (file) => tool(path.join('aurora-formats', 'profile-text.js')).readPlacement(tool(path.join('aurora-formats', 'profile-text.js')).parseFile(file)) };
      case 'propmaps': return { name: 'Prop map structural reader', read: (file) => tool(path.join('aurora-formats', 'propmaps.js')).inspectFile(file) };
      case 'arenaprofile': return { name: 'Arena profile fields', read: (file) => tool(path.join('aurora-formats', 'profile-text.js')).summary(tool(path.join('aurora-formats', 'profile-text.js')).parseFile(file)) };
      case 'particle-set': return { name: 'Particle set structure', read: (file) => tool(path.join('aurora-formats', 'particle-set.js')).readParticleSet(file) };
      default: return null;
    }
  }

  // Arena scenes, particle sets, and generic tables all share the JSFB container.
  // Route by identifier first, then by the arena-scene invariants.
  function readJsfb(file) {
    const inspector = tool('inspect-jsfb-graph.js');
    let headerIdent = null;
    try {
      const head = Buffer.alloc(8);
      const fd = fs.openSync(file, 'r');
      try { fs.readSync(fd, head, 0, 8, 0); } finally { fs.closeSync(fd); }
      headerIdent = head.toString('latin1', 4, 8);
    } catch (_error) {
      headerIdent = null;
    }
    if (headerIdent === 'Part') {
      const particle = tool(path.join('aurora-formats', 'particle-set.js')).readParticleSet(file);
      return { name: 'Particle set structure', report: particle, extra: null };
    }
    const scene = tool(path.join('arena-scene', 'scene-report.js'));
    const sceneReport = scene.inspectScene(file);
    if (sceneReport.valid) return { name: 'Arena scene report', report: sceneReport, extra: null };
    const graph = inspector.inspect(file);
    return {
      name: 'JSFB graph structure',
      report: {
        schema: 'aurora-forge/jsfb-graph-inspection/v1',
        file: graph.file,
        bytes: graph.bytes,
        sha256: graph.sha256,
        identifier: graph.identifier,
        rootOffset: graph.rootOffset,
        tableCount: graph.tableCount,
        truncated: graph.truncated,
        rootFields: graph.tables[0] ? graph.tables[0].fields.map((field) => ({
          id: field.id,
          kind: field.ref ? field.ref.kind : (field.storageWidth === undefined ? 'absent' : 'scalar'),
          vectorCount: field.ref && field.ref.kind === 'vector' ? field.ref.count : null,
          storageWidth: field.storageWidth === undefined ? null : field.storageWidth
        })) : []
      },
      extra: { arenaSceneRejected: sceneReport.errors }
    };
  }

  function inspect(filePath) {
    const resolved = path.resolve(String(filePath || ''));
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Choose a regular file to inspect.');
    if (stat.size <= 0) throw new Error('The chosen file is empty.');
    if (stat.size > MAX_BYTES) throw new Error(`The chosen file is larger than the ${MAX_BYTES} byte inspection limit.`);

    const detect = tool(path.join('aurora-formats', 'detect.js'));
    const buffer = fs.readFileSync(resolved);
    const detected = detect.detect(buffer, resolved);
    const result = {
      schema: 'aurora-forge-format-inspection/v1',
      file: resolved,
      bytes: stat.size,
      detected: detected,
      reader: null,
      report: null,
      notes: []
    };

    if (detected.format === 'jsfb') {
      const jsfb = readJsfb(resolved);
      result.reader = jsfb.name;
      result.report = jsfb.report;
      result.notes = jsfb.extra && jsfb.extra.arenaSceneRejected
        ? [`Arena scene reader rejected this table: ${jsfb.extra.arenaSceneRejected.join('; ')}`]
        : [];
      return result;
    }

    const reader = readerFor(detected.format);
    if (!reader) {
      result.notes.push(`No proven reader exists for ${detected.format} yet; only the detection result is reported.`);
      return result;
    }
    result.reader = reader.name;
    result.report = reader.read(resolved);
    return result;
  }

  // Formats this build can describe, for the page to display without opening a file.
  function capabilities() {
    const formats = [
      { format: 'jsfb', reader: 'Arena scene report, or JSFB graph structure' },
      { format: 'inst', reader: 'Audience .inst chunk table' },
      { format: 'ycl', reader: 'YCL chunk table' },
      { format: 'pck', reader: 'Wwise AKPK inventory' },
      { format: 'moveset25', reader: 'Moveset25 static structure' },
      { format: 'propsprofile', reader: 'Prop profile and placement' },
      { format: 'propmaps', reader: 'Prop map structural reader' },
      { format: 'particle-set', reader: 'Particle set structure' },
      { format: 'arenaprofile', reader: 'Arena profile fields' }
    ];
    return { schema: 'aurora-forge-format-capabilities/v1', toolsDir: toolsDir(), formats };
  }

  // Two-file comparison of arena scenes, and a propsprofile-vs-project check.
  // Both are read-only and report structure only.
  function compareScenes(fileA, fileB) {
    return tool('diff-arena-scene.js').diffArenaScenes(fileA, fileB);
  }

  function checkPropDependencies(profileFile, assetRoot) {
    return tool('prop-dependency-check.js').checkPropDependencies(profileFile, assetRoot);
  }

  return { inspect, capabilities, compareScenes, checkPropDependencies };
}

module.exports = { createFormatInspectorService };
