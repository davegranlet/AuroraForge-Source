'use strict';

// Per-child scan for the game imports folder.
//
// The imports root is a container, never a single mod. Each direct child is
// classified independently: a CAK file/folder uses the existing CAK scanner
// result, a loose folder goes through the read-only detectors (and the
// additive classifier where relevant), and an archive waits for extraction.

const fs = require('node:fs');
const path = require('node:path');
const { createStockCsaVariantReader } = require('./stock-csa-variant');

const ARCHIVE_EXT = new Set(['.rar', '.zip', '.7z']);
const ACTIONABLE = new Set(['accepted', 'convertible-additive', 'must-ask', 'unsupported-adapter', 'extract-archive']);
const MAX_WALK_DEPTH = 30;
const DEFAULT_STOCK_CSA = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Cutscene', 'CsaDatabase.jsfb');
let defaultStockCsaReader = null;

function defaultStockCsaVariant(motion) {
  if (!defaultStockCsaReader) defaultStockCsaReader = createStockCsaVariantReader(DEFAULT_STOCK_CSA);
  return defaultStockCsaReader(motion);
}

function norm(value) {
  return String(value || '').replace(/\\/g, '/');
}

function childRows(scan, name) {
  const prefix = norm(name).replace(/\/+$/, '') + '/';
  const wanted = norm(name);
  return [...(scan.imported || []), ...(scan.rejected || [])].filter((row) => {
    const candidates = [norm(row.file), norm(row.relative)].filter(Boolean);
    return candidates.some((file) => file === wanted || file.startsWith(prefix));
  });
}

function cakStatus(scan, name) {
  const rows = childRows(scan, name);
  const imported = (scan.imported || []).filter((row) => childRows({ imported: [row], rejected: [] }, name).length);
  const rejected = (scan.rejected || []).filter((row) => childRows({ imported: [], rejected: [row] }, name).length);
  const mustAskRows = rejected.filter((row) => Boolean(row.fixAvailable) && !row.autoFixable);
  const stockRows = imported.filter((row) => Array.isArray(row.stockPathHits) && row.stockPathHits.length);
  const guardRows = imported.filter((row) => row.stockPathGuardError);
  const stockReason = stockRows.length
    ? 'Stock asset path(s) need explicit overwrite mode: ' + stockRows.flatMap((row) => row.stockPathHits || []).slice(0, 5).join(', ')
    : guardRows.length
      ? 'The stock-path guard could not verify this CAK: ' + guardRows[0].stockPathGuardError
      : '';
  return {
    status: (stockRows.length || guardRows.length) ? 'must-ask' : imported.length ? 'accepted' : mustAskRows.length ? 'must-ask' : 'quarantined',
    counts: { total: rows.length, accepted: Math.max(0, imported.length - stockRows.length - guardRows.length), mustAsk: mustAskRows.length + stockRows.length + guardRows.length, unsupportedAdapter: 0, extractArchive: 0, quarantined: rejected.length - mustAskRows.length },
    reason: stockReason || (rejected.length ? (rejected[0].reason || '') : ''),
    rows
  };
}

function walkCaks(directory, depth = 0, state) {
  const tracker = state || { truncated: false };
  if (depth > MAX_WALK_DEPTH) { tracker.truncated = true; return []; }
  const out = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walkCaks(full, depth + 1, tracker));
    else if (entry.isFile() && /\.cak$/i.test(entry.name)) out.push(full);
  }
  return out;
}

function walkArchives(directory, depth = 0, state) {
  const tracker = state || { truncated: false };
  if (depth > MAX_WALK_DEPTH) { tracker.truncated = true; return []; }
  const out = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walkArchives(full, depth + 1, tracker));
    else if (entry.isFile() && ARCHIVE_EXT.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

function applyStockVariant(additive, readStockCsaVariant) {
  if (!additive || additive.status !== 'yes') return additive;
  if (typeof readStockCsaVariant !== 'function') {
    return {
      ...additive,
      status: 'must-ask',
      stockVariant: null,
      stockGroup: null,
      reason: 'Complete five-phase CAE, but the stock Csa variant could not be verified because no stock Csa reader is configured; failing closed.'
    };
  }
  let row;
  try {
    row = readStockCsaVariant(additive.sourceId);
  } catch (error) {
    return {
      ...additive,
      status: 'must-ask',
      stockVariant: null,
      stockGroup: null,
      reason: 'Complete five-phase CAE, but the stock Csa variant could not be read for source id ' + additive.sourceId + ' (' + error.message + '); failing closed.'
    };
  }
  if (!row) {
    return {
      ...additive,
      status: 'must-ask',
      stockVariant: null,
      stockGroup: null,
      reason: 'Complete five-phase CAE, but the stock CsaDatabase row for source id ' + additive.sourceId + ' is missing; the entrance variant cannot be verified (fail closed).'
    };
  }
  if (String(row.variant) !== 'Single') {
    return {
      ...additive,
      status: 'must-ask',
      stockVariant: row.variant,
      stockGroup: row.group,
      reason: 'Complete five-phase CAE, but stock source entrance ' + additive.sourceId + ' is a ' + row.variant + ' entrance (Csa variant=' + row.variant + ', group=' + row.group + '). The reviewed additive converter creates single-entrance rows and hardcodes variant Single; tag registration is not implemented.'
    };
  }
  return { ...additive, stockVariant: row.variant, stockGroup: row.group };
}

function looseStatus(plan, additive) {
  if (plan.kind === 'unsupported-adapter') return 'unsupported-adapter';
  if (plan.kind === 'archive-payload') return 'extract-archive';
  if (additive) {
    if (additive.status === 'yes') return 'convertible-additive';
    if (additive.status === 'refuse') return 'quarantined';
    return 'must-ask';
  }
  const statuses = (plan.items || []).map((item) => item.status);
  if (['loose-cae-payload', 'tribute', 'gorilla'].includes(plan.kind)) {
    if (statuses.includes('must-ask')) return 'must-ask';
    if (statuses.includes('accepted')) return 'convertible-additive';
  }
  if (statuses.includes('must-ask')) return 'must-ask';
  if (statuses.includes('accepted')) return 'accepted';
  return 'quarantined';
}

function scanImportChildren(importsRoot, options = {}) {
  const detectImportSource = options.detectImportSource;
  const classifyAdditive = typeof options.classifyAdditive === 'function' ? options.classifyAdditive : null;
  const readStockCsaVariant = typeof options.stockCsaVariant === 'function' ? options.stockCsaVariant : defaultStockCsaVariant;
  const scan = options.scan || { imported: [], rejected: [] };
  const log = typeof options.log === 'function' ? options.log : () => {};
  if (!detectImportSource) throw new Error('The loose-mod detector is not configured.');
  if (!fs.existsSync(importsRoot) || !fs.statSync(importsRoot).isDirectory()) {
    throw new Error('The imports folder does not exist.');
  }

  const children = [];
  const counts = { children: 0, accepted: 0, convertibleAdditive: 0, mustAsk: 0, unsupportedAdapter: 0, extractArchive: 0, quarantined: 0, cakRows: 0, looseItems: 0 };
  const warnings = [];
  const entries = fs.readdirSync(importsRoot, { withFileTypes: true })
    .sort((left, right) => left.name.toLowerCase().localeCompare(right.name.toLowerCase()));

  for (const entry of entries) {
    const full = path.join(importsRoot, entry.name);
    const base = { name: entry.name, path: full, kind: 'unknown', status: 'quarantined', counts: { total: 0, accepted: 0, mustAsk: 0, unsupportedAdapter: 0, extractArchive: 0, quarantined: 0 }, items: [], warnings: [] };
    let stat;
    try { stat = fs.lstatSync(full); } catch (error) {
      children.push({ ...base, reason: 'Cannot read this child: ' + error.message });
      counts.quarantined += 1;
      continue;
    }
    if (stat.isSymbolicLink()) {
      children.push({ ...base, kind: 'symlink', status: 'quarantined', reason: 'Symbolic link/reparse point; never followed.' });
      counts.quarantined += 1;
      counts.children += 1;
      continue;
    }

    if (stat.isFile() && /\.cak$/i.test(entry.name)) {
      const result = cakStatus(scan, entry.name);
      const child = { ...base, kind: 'cak-file', ...result };
      child.counts.total = Math.max(1, child.counts.total);
      children.push(child);
      counts[child.status === 'convertible-additive' ? 'convertibleAdditive' : child.status === 'must-ask' ? 'mustAsk' : child.status === 'accepted' ? 'accepted' : 'quarantined'] += 1;
      counts.cakRows += child.counts.total;
      counts.children += 1;
      continue;
    }

    if (stat.isFile() && ARCHIVE_EXT.has(path.extname(entry.name).toLowerCase())) {
      const child = { ...base, kind: 'archive', status: 'extract-archive', reason: 'Archive must be extracted before the contents can be classified.' };
      children.push(child);
      counts.extractArchive += 1;
      counts.children += 1;
      continue;
    }

    if (stat.isFile()) {
      const child = { ...base, kind: 'file', status: 'quarantined', reason: 'Not a CAK or a supported archive; nothing is imported from this file.' };
      children.push(child);
      counts.quarantined += 1;
      counts.children += 1;
      continue;
    }

    if (!stat.isDirectory()) {
      const child = { ...base, kind: 'special', status: 'quarantined', reason: 'Not a regular file or folder.' };
      children.push(child);
      counts.quarantined += 1;
      counts.children += 1;
      continue;
    }

    try {
      const plan = detectImportSource(full, { log });
      const walkState = { truncated: false };
      const caks = walkCaks(full, 0, walkState);
      const archives = walkArchives(full, 0, walkState);
      const archiveNames = archives.map((file) => path.relative(full, file).replace(/\\/g, '/'));
      const childWarnings = [...(plan.warnings || [])];
      if (walkState.truncated) childWarnings.push('Nested CAK/archive search stopped at depth ' + MAX_WALK_DEPTH + '; deeper files were not scanned.');
      const cakSet = caks.length > 0 && (plan.kind === 'unknown' || plan.kind === 'unsupported-adapter');
      if (cakSet) {
        const result = cakStatus(scan, entry.name);
        const mixed = archives.length > 0;
        const unsupported = plan.kind === 'unsupported-adapter' ? plan : null;
        const unsupportedReason = unsupported && unsupported.items && unsupported.items[0]
          ? unsupported.items[0].reason
          : unsupported ? 'This folder also contains a model/attire/prop payload with no additive adapter.' : '';
        const child = {
          ...base,
          kind: mixed ? 'cak-archive-folder' : 'cak-folder',
          ...result,
          items: unsupported ? (unsupported.items || []) : [],
          payloadClass: unsupported ? unsupported.payloadClass : null,
          archives: archiveNames,
          warnings: childWarnings,
          reason: [result.reason, unsupportedReason, mixed ? 'Archive payload found beside CAK files; extract and review it separately: ' + archiveNames.join(', ') + '.' : '']
            .filter(Boolean)
            .join(' ')
            || (result.rows.length ? 'CAK set scanned with the existing CAK import path.' : 'CAK files found, but the CAK scanner returned no row for this child.')
        };
        if (mixed) {
          child.counts = { ...child.counts, extractArchive: archives.length };
          child.warnings.push('Archive payload beside CAK files was not extracted: ' + archiveNames.join(', ') + '.');
        }
        if (unsupported) {
          // Keep the actionable CAK row, but never hide the unsupported payload.
          child.status = 'must-ask';
          child.counts = { ...child.counts, mustAsk: child.counts.mustAsk + 1 };
          child.warnings.push('Unsupported model/attire/prop payload beside the CAK was not imported: ' + unsupportedReason);
        } else if (mixed) {
          child.status = 'must-ask';
        }
        children.push(child);
        counts[child.status === 'must-ask' ? 'mustAsk' : child.status === 'accepted' ? 'accepted' : 'quarantined'] += 1;
        counts.cakRows += child.counts.total;
        if (unsupported) counts.unsupportedAdapter += 1;
        if (mixed) counts.extractArchive += 1;
        counts.children += 1;
        continue;
      }
      if (archives.length && plan.kind === 'unknown') {
        const child = {
          ...base,
          kind: 'archive-folder',
          status: 'extract-archive',
          counts: { ...base.counts, total: archives.length, extractArchive: archives.length },
          archives: archiveNames,
          warnings: childWarnings,
          reason: 'Nested archive(s) must be extracted before classification: ' + archiveNames.join(', ') + '.'
        };
        children.push(child);
        counts.extractArchive += 1;
        counts.children += 1;
        continue;
      }
      let additive = null;
      if (classifyAdditive && /cae|tribute|gorilla/i.test(plan.kind) && plan.kind !== 'gorilla-invalid' && plan.kind !== 'discovery-extracted-tree') {
        try { additive = classifyAdditive(full); }
        catch (error) { warnings.push(entry.name + ': additive plan failed (' + error.message + ')'); }
      }
      if (additive) additive = applyStockVariant(additive, readStockCsaVariant);
      let status = looseStatus(plan, additive);
      const unhandledArchives = archives.length > 0 && plan.kind !== 'archive-payload';
      let reason = additive ? additive.reason : (plan.items && plan.items[0] ? plan.items[0].reason : '');
      if (unhandledArchives) {
        status = 'must-ask';
        reason = (reason ? reason + ' ' : '') + 'Archive payload present and not extracted: ' + archiveNames.join(', ') + '.';
        childWarnings.push('Archive payload present and not extracted: ' + archiveNames.join(', ') + '.');
      }
      const child = {
        ...base,
        kind: plan.kind,
        status,
        items: plan.items || [],
        markers: plan.markers || [],
        archives: archiveNames,
        additive: additive ? { status: additive.status, sourceId: additive.sourceId, knownName: additive.knownName, missingPhases: additive.missingPhases, stockVariant: additive.stockVariant || null, stockGroup: additive.stockGroup || null, reason: additive.reason } : null,
        counts: {
          total: plan.counts ? plan.counts.total : (plan.items || []).length,
          accepted: plan.counts ? plan.counts.accepted : 0,
          mustAsk: plan.counts ? plan.counts.mustAsk : 0,
          unsupportedAdapter: plan.counts ? plan.counts.unsupportedAdapter || 0 : 0,
          extractArchive: plan.counts ? plan.counts.extractArchive || 0 : 0,
          quarantined: plan.counts ? plan.counts.quarantined : 0
        },
        warnings: childWarnings,
        reason
      };
      children.push(child);
      counts[status === 'convertible-additive' ? 'convertibleAdditive' : status === 'must-ask' ? 'mustAsk' : status === 'unsupported-adapter' ? 'unsupportedAdapter' : status === 'extract-archive' ? 'extractArchive' : status === 'accepted' ? 'accepted' : 'quarantined'] += 1;
      counts.looseItems += child.counts.total;
      counts.children += 1;
    } catch (error) {
      children.push({ ...base, kind: 'invalid', status: 'quarantined', reason: 'Child could not be classified: ' + error.message });
      counts.quarantined += 1;
      counts.children += 1;
    }
  }

  return {
    schema: 'auroraforge/import-children/v1',
    root: importsRoot,
    planOnly: true,
    noWrites: true,
    children,
    counts,
    hasImportable: children.some((child) => ACTIONABLE.has(child.status)),
    warnings
  };
}

module.exports = { scanImportChildren, ACTIONABLE };
