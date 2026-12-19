'use strict';

// Read-only source detectors for previous-tool mod packs.
//
// The detector never writes, copies, bakes, installs or executes anything. It
// answers: what producer shape is this, which files are recognized payload,
// which are additive-safe, which replace a stock path/ID and which are unknown.
// Unknown or malformed input is quarantined by default.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_FILES = 20000;
const MAX_BYTES = 8 * 1024 * 1024 * 1024;
const CHUNK = 1024 * 1024;
const POSITIONAL_ENTRANCE_IDS = new Map([
  [856, 'MURPHY'],
  [864, 'NATOLI'],
  [905, 'PAT'],
  [907, 'PATRICIA'],
  [908, 'PATRICK']
]);
const ENTITLEMENT = 'hide/hidectrldata.hidelink.jsfb';
const SCRIPT_EXTENSIONS = new Set(['.exe', '.dll', '.cmd', '.bat', '.ps1', '.cs', '.js', '.py', '.vbs', '.scr']);
const PAYLOAD_EXTENSIONS = new Set(['.jsfb', '.sdb', '.dds', '.mcd', '.mtls', '.hkt', '.propmaps', '.pkmm', '.mp3', '.clips', '.adefs', '.pac', '.pck', '.tdb']);
const DISCOVERY_ROOTS = new Set(['audio', 'characters', 'cutscene', 'entrances', 'roster', 'sdb', 'ui', 'environment', 'particle', 'props', 'createshow', 'movies', 'animation', 'data']);
const ADDITIVE_ID_MIN = 14000;

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!read) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex').toUpperCase();
}

function norm(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

function lower(value) {
  return norm(value).toLowerCase();
}

function safeRelative(root, file) {
  const relative = norm(path.relative(root, file));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return '';
  const parts = relative.split('/');
  if (parts.some((part) => part === '..' || part === '.' || part === '')) return '';
  return relative;
}

function walk(root, log) {
  const files = [];
  let totalBytes = 0;
  const queue = [{ dir: root, depth: 0 }];
  while (queue.length) {
    const current = queue.shift();
    let entries;
    try { entries = fs.readdirSync(current.dir, { withFileTypes: true }); }
    catch (error) { log('detector: cannot read ' + current.dir + ' (' + error.message + ')'); continue; }
    for (const entry of entries) {
      const full = path.join(current.dir, entry.name);
      const relative = safeRelative(root, full);
      let stat;
      try { stat = fs.lstatSync(full); } catch (_error) { continue; }
      if (entry.isSymbolicLink() || stat.isSymbolicLink()) {
        files.push({ relative, path: full, bytes: 0, symlink: true, directory: false });
        continue;
      }
      if (entry.isDirectory()) {
        if (current.depth < 30) queue.push({ dir: full, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      totalBytes += stat.size;
      if (files.length >= MAX_FILES) throw new Error('The source has more than ' + MAX_FILES + ' files; it was quarantined without a write.');
      if (totalBytes > MAX_BYTES) throw new Error('The source is larger than 8 GiB; it was quarantined without a write.');
      files.push({ relative, path: full, bytes: stat.size, symlink: false, directory: false });
    }
  }
  return files.sort((left, right) => left.relative.toLowerCase().localeCompare(right.relative.toLowerCase()));
}

function entranceIdFromPath(relative) {
  const base = path.basename(relative).toLowerCase();
  let match = base.match(/^\d{2}(\d{5})\.(adefs|clips|jsfb)$/);
  if (match) return Number(match[1]);
  match = base.match(/^(\d{5})\.jsfb$/);
  if (match) return Number(match[1]);
  match = relative.match(/(?:^|\/)(\d{4})_[^/]+/);
  if (match) return Number(match[1]);
  return null;
}

function looksLikeCae(relative) {
  const value = lower(relative);
  return value.startsWith('animation/caeadvanced/')
    || value.startsWith('cutscene/caeadvanced/')
    || value.startsWith('particle/')
    || value.startsWith('props/')
    || value.startsWith('arena props/')
    || value.startsWith('ui/propmods/');
}

function classifyPayloadFile(relative, options = {}) {
  const value = lower(relative);
  const ext = path.extname(value);
  const base = path.basename(value);
  if (SCRIPT_EXTENSIONS.has(ext)) return { status: 'quarantined', action: 'quarantine', reason: 'Executable/script content is never run or imported.' };
  if (value === ENTITLEMENT || value.endsWith('/' + ENTITLEMENT)) return { status: 'quarantined', action: 'quarantine', reason: 'Hide entitlement data (Hide/HideCtrlData.hidelink.jsfb) is never copied or shipped.' };
  if (value.endsWith('/config.ini') || value === 'config.ini') return { status: 'quarantined', action: 'quarantine', reason: 'Producer host configuration is not mod payload.' };
  if (value.startsWith('backup_data/vanilla/')) return { status: 'quarantined', action: 'quarantine', reason: 'Vanilla reference backup; not import payload.' };
  if (value.endsWith('cutscene/cutscenenoregistry.jsfb')) return { status: 'must-ask', action: 'review', reason: 'Whole-file cutscene registry replacement; needs a row-level merge, never a file copy.' };
  if (value.endsWith('/sdb/eng.sdb') || value === 'sdb/eng.sdb') return { status: 'must-ask', action: 'review', reason: 'Shared SDB provider; only one SDB can win and a replacement needs explicit consent.' };
  if (options.positionalIds && options.positionalIds.size) {
    const id = entranceIdFromPath(relative);
    if (id !== null && options.positionalIds.has(id)) {
      return { status: 'must-ask', action: 'review', reason: 'Positional stock entrance index ' + id + ' collides with stock ' + options.positionalIds.get(id) + '.' };
    }
  }
  if (looksLikeCae(relative)) {
    if (value.startsWith('props/') || value.startsWith('arena props/') || value.startsWith('ui/propmods/')) {
      const id = entranceIdFromPath(relative);
      return { status: 'must-ask', action: 'review', reason: 'Prop payload' + (id !== null ? ' at id ' + id : '') + '; prop registration and ID allocation are required, never a stock prop-path copy.' };
    }
    if (value.startsWith('particle/')) {
      return { status: 'must-ask', action: 'review', reason: 'Particle payload; particle registration is required, never a stock particle-path copy.' };
    }
    const id = entranceIdFromPath(relative);
    if (id !== null && id >= ADDITIVE_ID_MIN) {
      return { status: 'accepted', action: 'stage-additive', reason: 'Additive band id ' + id + '; no stock path/ID replacement.' };
    }
    if (id !== null) {
      return { status: 'must-ask', action: 'review', reason: 'Uses stock/previous-game entrance id ' + id + '; remap to a new additive ID or explicitly consent to replacement.' };
    }
    return { status: 'must-ask', action: 'review', reason: 'Recognized CAE/prop payload without a verifiable additive id.' };
  }
  if (PAYLOAD_EXTENSIONS.has(ext)) return { status: 'quarantined', action: 'quarantine', reason: 'Recognized data extension at an unrecognized virtual path; no safe placement is proven.' };
  return { status: 'quarantined', action: 'quarantine', reason: 'Unknown file type or path; quarantined by default.' };
}

function baseResult(sourcePath, kind, files, markers, warnings) {
  const items = files.map((file) => {
    if (file.symlink) return { ...file, status: 'quarantined', action: 'quarantine', reason: 'Symbolic link/reparse point; never followed.' };
    return file;
  });
  const counts = { total: items.length, accepted: 0, quarantined: 0, mustAsk: 0, unsupportedAdapter: 0, extractArchive: 0, bytes: 0 };
  for (const item of items) {
    counts.bytes += Number(item.bytes || 0);
    if (item.status === 'accepted') counts.accepted += 1;
    else if (item.status === 'must-ask') counts.mustAsk += 1;
    else if (item.status === 'unsupported-adapter') counts.unsupportedAdapter += 1;
    else if (item.status === 'extract-archive') counts.extractArchive += 1;
    else counts.quarantined += 1;
  }
  return {
    schema: 'auroraforge/import-detect/v1',
    sourcePath,
    kind,
    markers,
    planOnly: true,
    noWrites: true,
    items,
    counts,
    warnings: warnings || []
  };
}

function detectGorilla(root, files, log) {
  const checksPath = path.join(root, 'Data', 'payload_checks.json');
  const entrancesPath = path.join(root, 'Data', 'entrances.json');
  const markers = [];
  if (fs.existsSync(path.join(root, 'Data', 'Payload', 'BakeMe'))) markers.push('Data/Payload/BakeMe');
  if (fs.existsSync(path.join(root, 'Manual Install', 'BakeMe'))) markers.push('Manual Install/BakeMe');
  if (!fs.existsSync(checksPath)) return null;
  markers.push('Data/payload_checks.json');
  let checks;
  try { checks = JSON.parse(fs.readFileSync(checksPath, 'utf8')); }
  catch (error) { return baseResult(root, 'gorilla-invalid', files.map((file) => ({ ...file, status: 'quarantined', action: 'quarantine', reason: 'payload_checks.json is unreadable: ' + error.message })), markers, ['Malformed Gorilla payload manifest.']); }
  if (!Array.isArray(checks)) return baseResult(root, 'gorilla-invalid', files.map((file) => ({ ...file, status: 'quarantined', action: 'quarantine', reason: 'payload_checks.json is not an array.' })), markers, ['Malformed Gorilla payload manifest.']);
  const expected = new Map(checks.map((row) => [lower(row && row.path), String(row && row.sha256 || '').toUpperCase()]));
  let entranceIds = [];
  if (fs.existsSync(entrancesPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(entrancesPath, 'utf8'));
      entranceIds = (Array.isArray(parsed) ? parsed : []).map((row) => Number(row && (row.id || row.entranceId))).filter(Number.isInteger);
    } catch (_error) { /* reported through the payload check */ }
  }
  const positional = new Set([...POSITIONAL_ENTRANCE_IDS.keys()].filter((id) => entranceIds.includes(id)));
  const items = [];
  for (const file of files) {
    const value = lower(file.relative);
    let row = { ...file, checkedPath: null };
    if (value === 'data/payload_checks.json' || value === 'data/entrances.json' || value === 'data/prop_ids.json') {
      row = { ...row, status: 'quarantined', action: 'quarantine', reason: 'Producer metadata is checked, never imported.' };
    } else if (value.startsWith('data/payload/bakeme/') || value.startsWith('manual install/bakeme/')) {
      const prefix = value.startsWith('data/payload/bakeme/') ? 'data/payload/bakeme/' : 'manual install/bakeme/';
      const rel = norm(file.relative).slice(norm(file.relative).length - (value.length - prefix.length));
      const expectedHash = expected.get(lower(rel));
      if (!expectedHash) row = { ...row, status: 'quarantined', action: 'quarantine', reason: 'File is not listed in payload_checks.json.' };
      else if (sha256File(file.path) !== expectedHash) row = { ...row, status: 'quarantined', action: 'quarantine', reason: 'SHA-256 does not match payload_checks.json.' };
      else row = { ...row, ...classifyPayloadFile(rel, { positionalIds: POSITIONAL_ENTRANCE_IDS }), sha256: expectedHash };
    } else {
      row = { ...row, ...classifyPayloadFile(file.relative, { positionalIds: POSITIONAL_ENTRANCE_IDS }) };
    }
    items.push(row);
  }
  // Two BakeMe trees must be byte-identical; a difference is a must-ask.
  const warnings = [];
  for (const [leftPrefix, rightPrefix] of [['Data/Payload/BakeMe/', 'Manual Install/BakeMe/']]) {
    const left = new Map(items.filter((item) => lower(item.relative).startsWith(lower(leftPrefix))).map((item) => [lower(item.relative).slice(lower(leftPrefix).length), item]));
    for (const item of items.filter((entry) => lower(entry.relative).startsWith(lower(rightPrefix)))) {
      const rel = lower(item.relative).slice(lower(rightPrefix).length);
      const other = left.get(rel);
      if (!other) { warnings.push('Manual Install file has no Data/Payload twin: ' + rel); continue; }
      if (other.sha256 && item.sha256 && other.sha256 !== item.sha256) {
        item.status = 'must-ask'; item.action = 'review'; item.reason = 'The two BakeMe copies differ; choose one explicitly.';
      }
    }
  }
  if (positional.size) warnings.push('Gorilla positional entrance collision(s): ' + [...positional].map((id) => id + '=' + POSITIONAL_ENTRANCE_IDS.get(id)).join(', '));
  return baseResult(root, 'gorilla', items, markers, warnings);
}

function detectTribute(root, files) {
  const hasBakeMe = fs.existsSync(path.join(root, 'BakeMe'));
  const hasCharacters = fs.existsSync(path.join(root, 'BakeMe_Characters'));
  const hasBackup = fs.existsSync(path.join(root, 'BACKUP_DATA', 'VANILLA'));
  const hasConfig = fs.existsSync(path.join(root, 'Config.ini'));
  if (!hasBakeMe && !hasCharacters && !hasBackup && !hasConfig) return null;
  const markers = [hasBakeMe ? 'BakeMe' : '', hasCharacters ? 'BakeMe_Characters' : '', hasBackup ? 'BACKUP_DATA/VANILLA' : '', hasConfig ? 'Config.ini' : ''].filter(Boolean);
  let autoBake = false;
  if (hasConfig) {
    try { autoBake = /CakeviewPath|AutoBake|Auto-Bake/i.test(fs.readFileSync(path.join(root, 'Config.ini'), 'utf8')); }
    catch (_error) { /* config remains a quarantine item */ }
  }
  const items = files.map((file) => {
    const relative = norm(file.relative);
    const value = lower(relative);
    if (value === 'config.ini' || value === 'backup_data/vanilla/' || value.startsWith('backup_data/vanilla/')) {
      return { ...file, status: 'quarantined', action: 'quarantine', reason: 'Tribute host/reference file; not mod payload.' };
    }
    if (value.startsWith('bakeme_') || value.startsWith('bakeme/')) {
      const rel = relative.replace(/^BakeMe_Characters\//i, '').replace(/^BakeMe\//i, '');
      return { ...file, ...classifyPayloadFile(rel) };
    }
    return { ...file, ...classifyPayloadFile(relative) };
  });
  return baseResult(root, 'tribute', items, markers, autoBake ? ['Auto-Bake/CakeView shape detected; CakeView is never launched by the importer.'] : []);
}

function detectDiscovery(root, files) {
  const base = path.basename(root).toLowerCase();
  const children = fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const selfData = base === 'discovery data';
  const hasDiscoveryData = selfData || children.some((name) => name.toLowerCase() === 'discovery data');
  const hasDiscoveryPack = children.some((name) => /^discovery_.+_\d+$/i.test(name));
  const extractedTree = base === 'discovery' && !hasDiscoveryData && children.some((name) => ['audio', 'characters', 'cutscene', 'entrances', 'roster', 'sdb', 'ui'].includes(name.toLowerCase()));
  if (!hasDiscoveryData && !hasDiscoveryPack && !extractedTree) return null;
  const markers = [hasDiscoveryData ? 'discovery data' : '', hasDiscoveryPack ? 'discovery_*' : '', extractedTree ? 'extracted discovery tree' : ''].filter(Boolean);
  const items = files.map((file) => {
    const relative = norm(file.relative);
    const value = lower(relative);
    if (extractedTree) return { ...file, status: 'quarantined', action: 'quarantine', reason: 'Extracted game tree, not a mod; never imported.' };
    if (value.startsWith('scripts/') || value.includes('/scripts/')) return { ...file, status: 'quarantined', action: 'quarantine', reason: 'Discovery/script files are never replaced or executed.' };
    const rel = relative.replace(/^discovery data\//i, '').replace(/^discovery_[^/]+\//i, '');
    const first = lower(rel).split('/')[0];
    const ext = path.extname(rel).toLowerCase();
    if (DISCOVERY_ROOTS.has(first) && PAYLOAD_EXTENSIONS.has(ext)) {
      return { ...file, status: 'must-ask', action: 'review', reason: 'Discovery payload targets a stock virtual path; replacement needs explicit consent or an additive rebake.' };
    }
    return { ...file, ...classifyPayloadFile(rel) };
  });
  return baseResult(root, extractedTree ? 'discovery-extracted-tree' : 'discovery', items, markers, []);
}

function loosePackageShape(files, values) {
  const profileFiles = files.filter((file) => /(^|\/)profile\.json$/i.test(norm(file.relative)));
  const propConfigs = files.filter((file) => /propconfig\.jsfb$/i.test(norm(file.relative)));
  const propIds = new Set();
  const weaponIds = new Set();
  let type2Profiles = 0;
  let malformedProfiles = 0;
  for (const file of profileFiles.slice(0, 64)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file.path, 'utf8').replace(/^\uFEFF/, ''));
      if (parsed && Number(parsed.Type) === 2) type2Profiles += 1;
      const prop = parsed && parsed.PropData;
      const weapon = parsed && parsed.WeaponData;
      if (prop && Number.isInteger(Number(prop.prop_id))) propIds.add(Number(prop.prop_id));
      if (weapon && Number.isInteger(Number(weapon.weapon_id))) weaponIds.add(Number(weapon.weapon_id));
    } catch (_error) { malformedProfiles += 1; }
  }
  const hasBaseModel = values.some((value) => /(^|\/)basemodel\//.test(value) || /(^|\/)basemodel\.mcd$/.test(value));
  const hasModelRoot = values.some((value) => value.startsWith('characters/') || /(^|\/)characters\//.test(value));
  const attireDirs = new Set();
  for (const value of values) {
    const match = value.match(/(?:^|\/)([^/]*attire[^/]*)\//);
    if (match) attireDirs.add(match[1]);
  }
  const hasAttire = attireDirs.size > 0 || values.some((value) => /(^|\/)(attire|costumes?)(\/|$)/.test(value));
  const hasMcd = values.some((value) => /\.mcd$/i.test(value));
  const hasYcl = values.some((value) => /\.ycl$/i.test(value));
  const hasJmtl = values.some((value) => /\.jmtl$/i.test(value));
  const hasHavok = values.some((value) => /\.hkt$/i.test(value));
  const hasAudio = values.some((value) => /\.(mp3|wav|wem|ogg|pck)$/i.test(value));
  const hasProp = propConfigs.length > 0 || type2Profiles > 0 || propIds.size > 0 || weaponIds.size > 0
    || values.some((value) => value.startsWith('props/') || value.startsWith('arena props/') || value.startsWith('ui/propmods/'));
  const hasModelEvidence = hasBaseModel || hasAttire || hasModelRoot;
  const hasLooseAsset = hasMcd || hasYcl || hasJmtl || hasHavok;
  return {
    hasProp,
    hasBaseModel,
    hasModelRoot,
    hasAttire,
    hasModelEvidence,
    hasAudio,
    hasMcd,
    hasYcl,
    hasJmtl,
    hasHavok,
    hasLooseAsset,
    propConfigs: propConfigs.length,
    profiles: profileFiles.length,
    malformedProfiles,
    type2Profiles,
    propIds: [...propIds].sort((left, right) => left - right),
    weaponIds: [...weaponIds].sort((left, right) => left - right),
    attireDirs: [...attireDirs]
  };
}

function unsupportedLooseAdapter(root, files, values) {
  const caeFiles = files.filter((file) => /(?:^|\/)\d{2}\d{5}\.(?:adefs|clips|jsfb)$/i.test(file.relative));
  if (caeFiles.length) return null;
  const shape = loosePackageShape(files, values);
  if (!shape.hasProp && !shape.hasBaseModel && !shape.hasModelRoot && !shape.hasAttire && !shape.hasMcd && !shape.hasYcl && !shape.hasJmtl && !shape.hasHavok && !shape.profiles) return null;
  const extCounts = new Map();
  for (const file of files) {
    const ext = path.extname(file.relative).toLowerCase() || '(none)';
    extCounts.set(ext, (extCounts.get(ext) || 0) + 1);
  }
  const extSummary = [...extCounts.entries()].sort((left, right) => right[1] - left[1]).map(([ext, count]) => count + ' ' + ext).join(', ');
  const detail = [];
  if (shape.propConfigs) detail.push(shape.propConfigs + ' PropConfig.jsfb');
  if (shape.type2Profiles) detail.push(shape.type2Profiles + ' profile.json with Type=2');
  if (shape.malformedProfiles) detail.push(shape.malformedProfiles + ' unreadable profile.json');
  if (shape.profiles) detail.push(shape.profiles + ' profile.json');
  if (shape.propIds.length) detail.push('prop IDs ' + shape.propIds[0] + (shape.propIds.length > 1 ? '-' + shape.propIds[shape.propIds.length - 1] : ''));
  if (shape.weaponIds.length) detail.push('weapon IDs ' + shape.weaponIds[0] + (shape.weaponIds.length > 1 ? '-' + shape.weaponIds[shape.weaponIds.length - 1] : ''));
  if (shape.attireDirs.length) detail.push('attire folder(s) ' + shape.attireDirs.join(', '));
  if (shape.hasBaseModel) detail.push('BaseModel present');
  detail.push(files.length + ' files (' + extSummary + ')');
  let adapter;
  let payloadClass;
  let reason;
  if (shape.hasProp && shape.hasModelEvidence) {
    adapter = 'character model + attire/costume and prop/weapon (mixed)';
    payloadClass = 'mixed-model-prop-payload';
    reason = 'Mixed character model/attire and prop/weapon payload (' + detail.join('; ') + '). Both the model/attire adapter and the prop/weapon registration adapter would be required; neither is available, so the folder cannot be classified as a single prop pack or a single character model.';
  } else if (shape.hasProp) {
    adapter = 'prop/weapon registration';
    payloadClass = 'prop-weapon-package';
    reason = 'Prop/weapon payload (' + detail.join('; ') + '). No prop/weapon registration adapter is available yet; it cannot be mapped to a stock prop path, weapon ID table or CAK without a registration plan.';
  } else if (shape.hasBaseModel || shape.hasAttire) {
    adapter = 'character model + attire/costume';
    payloadClass = 'model-attire-payload';
    reason = 'Character model/attire payload (' + detail.join('; ') + '). No model/attire import adapter is available yet; it cannot be mapped to stock CAS, character or attire paths.';
    if (!shape.hasAudio && values.some((value) => /announcer/i.test(value))) {
      reason = 'Folder name mentions Announcer, but this is not audio: 0 audio files and the payload is a model/attire pair (' + detail.join('; ') + '). No model/attire import adapter is available yet; it cannot be mapped to stock CAS, character or attire paths.';
    }
  } else if (shape.hasModelRoot) {
    adapter = 'character model';
    payloadClass = 'character-model-payload';
    reason = 'Character model payload (' + detail.join('; ') + '). No character model import adapter is available yet; it cannot be mapped to stock character paths.';
  } else {
    adapter = 'unverified model/prop payload';
    payloadClass = 'unverified-model-prop-payload';
    reason = 'Loose model/prop-like files without a verified character-model or prop/weapon marker (' + detail.join('; ') + '). They cannot be classified as a character model; no model or prop registration adapter is available, so this needs explicit review.';
  }
  const result = baseResult(root, 'unsupported-adapter', files.map((file) => ({
    ...file,
    status: 'unsupported-adapter',
    action: 'unsupported',
    missingAdapter: adapter,
    payloadClass,
    reason
  })), [], [reason]);
  result.payloadClass = payloadClass;
  result.missingAdapter = adapter;
  return result;
}

function detectLoose(root, files) {
  const values = files.map((file) => lower(file.relative));
  const archives = files.filter((file) => /\.(rar|zip|7z)$/i.test(file.relative));
  if (archives.length && archives.length === files.length) {
    const names = archives.map((file) => file.relative);
    const reason = archives.length === 1
      ? 'Archive must be extracted before the payload can be classified: ' + names[0] + '.'
      : archives.length + ' archives must be extracted before either payload can be classified: ' + names.join(', ') + '.';
    const result = baseResult(root, 'archive-payload', files.map((file) => ({
      ...file,
      status: 'extract-archive',
      action: 'extract',
      reason
    })), [], [reason]);
    result.payloadClass = 'archive-payload';
    return result;
  }
  const unsupported = unsupportedLooseAdapter(root, files, values);
  if (unsupported) return unsupported;
  const hasRegistry = values.some((value) => value.endsWith('cutscene/cutscenenoregistry.jsfb'));
  const caeFiles = files.filter((file) => looksLikeCae(file.relative));
  const adefsIds = new Set(caeFiles.filter((file) => lower(file.relative).endsWith('.adefs')).map((file) => entranceIdFromPath(file.relative)));
  const clipsIds = new Set(caeFiles.filter((file) => lower(file.relative).endsWith('.clips')).map((file) => entranceIdFromPath(file.relative)));
  const incompleteIds = new Set([...clipsIds].filter((id) => id !== null && !adefsIds.has(id)));
  const items = files.map((file) => {
    const row = classifyPayloadFile(file.relative, { positionalIds: POSITIONAL_ENTRANCE_IDS });
    const id = entranceIdFromPath(file.relative);
    if (id !== null && incompleteIds.has(id) && /\.(clips|jsfb)$/i.test(file.relative)) {
      return { ...file, status: 'quarantined', action: 'quarantine', reason: 'Incomplete CAE pair: no .adefs for entrance id ' + id + '.' };
    }
    return { ...file, ...row };
  });
  const kind = hasRegistry && caeFiles.length === 0 ? 'registry-replacement'
    : caeFiles.length && incompleteIds.size ? 'incomplete-cae-payload'
      : caeFiles.length ? 'loose-cae-payload'
        : files.some((file) => lower(file.relative).startsWith('props/')) ? 'prop-subtree'
          : 'unknown';
  return baseResult(root, kind, items, [], []);
}

function detectImportSource(sourcePath, options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  const root = path.resolve(String(sourcePath || ''));
  if (!sourcePath || !fs.existsSync(root)) return { schema: 'auroraforge/import-detect/v1', sourcePath: root, kind: 'unknown', planOnly: true, noWrites: true, items: [], counts: { total: 0, accepted: 0, quarantined: 0, mustAsk: 0, bytes: 0 }, warnings: ['Source does not exist.'] };
  const stat = fs.lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) return { schema: 'auroraforge/import-detect/v1', sourcePath: root, kind: 'unknown', planOnly: true, noWrites: true, items: [], counts: { total: 0, accepted: 0, quarantined: 0, mustAsk: 0, bytes: 0 }, warnings: ['Source is not a regular directory.'] };
  let files;
  try { files = walk(root, log); }
  catch (error) { return { schema: 'auroraforge/import-detect/v1', sourcePath: root, kind: 'invalid', planOnly: true, noWrites: true, items: [], counts: { total: 0, accepted: 0, quarantined: 0, mustAsk: 0, bytes: 0 }, warnings: [error.message] }; }
  return detectGorilla(root, files, log)
    || detectTribute(root, files)
    || detectDiscovery(root, files)
    || detectLoose(root, files);
}

module.exports = {
  detectImportSource,
  classifyPayloadFile,
  entranceIdFromPath,
  POSITIONAL_ENTRANCE_IDS,
  MAX_FILES,
  MAX_BYTES
};
