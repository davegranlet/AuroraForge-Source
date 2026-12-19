'use strict';
// Aurora Forge — cutscene catalog (Director Hub `.cutscenes.csv`) reader and validator.
//
// Measured format, spec: ../../SPEC.md Part C. The catalog is a flat CSV join of the
// 2K26 CdefDatabase (per cast-phase record) and CsaDatabase (per logical cutscene) for
// one game build. Aurora does not ship the author's file; this module describes the
// format so a user's own catalog export can be checked, and so the Theatre-style
// motion-id -> physical-record resolution can be reproduced from our own data.
//
// No third-party code, no copied strings beyond the column identifiers a reader must
// match to interoperate.

const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Field definitions. `names` is the accepted candidate set, in preference order:
// the shipped file uses the first name; the others are the aliases the reference
// reader accepts (matching is case-insensitive and exact).
// ---------------------------------------------------------------------------
const FIELDS = [
  { key: 'physicalCdefId', names: ['physical_cdef_id', 'cdef_id', 'physical_id', 'cutscene_id'], required: true },
  { key: 'logicalMotionId', names: ['logical_motion_id', 'motion_id', 'logical_id', 'cutscene_no'], required: true },
  { key: 'durationFrames', names: ['duration_frames', 'duration_or_end_frame', 'end_frame', 'duration'], required: true },
  { key: 'castCount', names: ['cast_count', 'assignable_cast_count'], required: true },
  { key: 'category', names: ['category', 'source_category'], required: true },
  { key: 'variant', names: ['variant', 'match_variant'], required: false },
  { key: 'castShape', names: ['cast_shape', 'shape'], required: false },
  { key: 'label', names: ['label'], required: false },
  { key: 'source', names: ['source', 'asset_source'], required: false },
  { key: 'mappingKind', names: ['mapping_kind'], required: false },
  { key: 'csaPathHash', names: ['csa_path_hash'], required: false },
  { key: 'csaEntryIndex', names: ['csa_entry_index'], required: false },
  { key: 'csaVectorIndex', names: ['csa_vector_index'], required: false },
];

const KNOWN_CATEGORIES = ['Entrance', 'Victory', 'Promo', 'Universe', 'Career', 'Showcase', 'Orion', 'Championship'];
const KNOWN_MAPPING_KINDS = ['explicit_direct', 'explicit_segment', 'explicit_redirect'];
// Cast phases are the 2-digit prefix of a physical record id.
const PHASE_BASE = 10;
const PHASE_COUNT = 5;
const PHASE_STRIDE = 100000;

// ---------------------------------------------------------------------------
// CSV: RFC 4180 quoting, `\n` or `\r\n`, optional UTF-8 BOM, no comment lines.
// ---------------------------------------------------------------------------
function parseCsv(text, options) {
  const opts = options || {};
  const errors = [];
  if (typeof text !== 'string') throw new TypeError('parseCsv expects a string');
  let src = text;
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const rows = [];
  let field = '';
  let row = [];
  let quoted = false;
  let line = 1;
  let col = 0;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (field.length) {
        errors.push({ code: 'csv_quote_in_field', line, column: col, detail: 'quote opens inside an unquoted field' });
      }
      quoted = true;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      col += 1;
      continue;
    }
    if (ch === '\r') {
      // tolerate CRLF and a lone CR
      if (src[i + 1] === '\n') continue;
      errors.push({ code: 'csv_bare_cr', line, column: col, detail: 'carriage return outside a quoted field' });
      continue;
    }
    if (ch === '\n') {
      row.push(field);
      rows.push({ line, fields: row });
      row = [];
      field = '';
      col = 0;
      line += 1;
      continue;
    }
    field += ch;
  }
  if (quoted) errors.push({ code: 'csv_unterminated_quote', line, column: col, detail: 'end of input inside a quoted field' });
  if (field.length || row.length) {
    row.push(field);
    rows.push({ line, fields: row });
  }
  // Drop trailing blank lines only; a blank line in the body is a rejected row.
  while (rows.length && rows[rows.length - 1].fields.length === 1 && rows[rows.length - 1].fields[0] === '') rows.pop();
  if (opts.maxRows && rows.length > opts.maxRows) errors.push({ code: 'csv_too_many_rows', line: rows[opts.maxRows].line, column: 0, detail: `${rows.length} rows, limit ${opts.maxRows}` });
  return { header: rows.length ? rows[0].fields : [], body: rows.slice(1), errors };
}

// ---------------------------------------------------------------------------
// Schema resolution
// ---------------------------------------------------------------------------
function resolveSchema(header) {
  const lower = header.map((h) => h.trim().toLowerCase());
  const map = {};
  const index = {};
  const used = {};
  for (const f of FIELDS) {
    let found = -1;
    let name = null;
    for (const cand of f.names) {
      const at = lower.indexOf(cand);
      if (at >= 0) {
        found = at;
        name = cand;
        break;
      }
    }
    if (found >= 0) {
      index[f.key] = found;
      map[f.key] = name;
      used[f.key] = name;
    }
  }
  const missing = FIELDS.filter((f) => f.required && !(f.key in index)).map((f) => f.key);
  const duplicateHeaders = [];
  const seen = new Map();
  lower.forEach((h, i) => {
    if (!h) return;
    if (seen.has(h)) duplicateHeaders.push({ name: h, columns: [seen.get(h), i] });
    else seen.set(h, i);
  });
  return { lower, index, used, missing, duplicateHeaders };
}

function cryptoDigest(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// ---------------------------------------------------------------------------
// Canonical string form of the 64-bit CSA identity. Mirrors the rule already
// established for CsaDatabase field 0 in animation/tools/csa-2k26-id.js:
// FNV-1a64 over the lowercased relative CutsceneAssembly path.
// ---------------------------------------------------------------------------
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const MASK64 = 0xffffffffffffffffn;

function fnv1a64(text) {
  let hash = FNV64_OFFSET;
  for (const byte of Buffer.from(text, 'utf8')) {
    hash ^= BigInt(byte);
    hash = (hash * FNV64_PRIME) & MASK64;
  }
  return hash;
}

function csaPathFor(motionId) {
  return `cutscene/cutsceneassembly/${motionId}.jsfb`;
}

function csaIdForMotion(motionId) {
  if (!Number.isInteger(motionId) || motionId < 0 || motionId > 0xffffffff) {
    throw new RangeError('motionId must be an unsigned 32-bit integer');
  }
  return fnv1a64(csaPathFor(motionId));
}

function hex64(value) {
  return '0x' + value.toString(16).toUpperCase().padStart(16, '0');
}

function parseHex64(text) {
  const t = text.trim();
  if (!/^0x[0-9a-fA-F]{1,16}$/.test(t)) return null;
  return BigInt(t);
}

// ---------------------------------------------------------------------------
// Load + validate
// ---------------------------------------------------------------------------
function toInt(text) {
  const t = text.trim();
  if (!/^-?\d+$/.test(t)) return null;
  return Number(t);
}

function loadCatalog(bufferOrText, options) {
  const opts = options || {};
  const buffer = Buffer.isBuffer(bufferOrText) ? bufferOrText : Buffer.from(String(bufferOrText), 'utf8');
  const text = buffer.toString('utf8');
  const diagnostics = [];
  const add = (severity, code, extra) => diagnostics.push(Object.assign({ severity, code }, extra || {}));

  const sha256 = cryptoDigest(buffer);
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    add('info', 'bom_present', { detail: 'UTF-8 BOM; tolerated' });
  }
  const csv = parseCsv(text, { maxRows: opts.maxRows });
  for (const e of csv.errors) add('error', e.code, { line: e.line, column: e.column, detail: e.detail });

  const schema = resolveSchema(csv.header);
  for (const key of schema.missing) {
    const f = FIELDS.find((x) => x.key === key);
    add('error', 'header_missing_required', { detail: `${key} (any of ${f.names.join(', ')})` });
  }
  for (const d of schema.duplicateHeaders) {
    add('warn', 'header_duplicate', { detail: `${d.name} at columns ${d.columns.join(', ')}` });
  }
  for (const [key, name] of Object.entries(schema.used)) {
    const canonical = FIELDS.find((f) => f.key === key).names[0];
    if (name !== canonical) add('info', 'header_alias', { detail: `${key} read from column "${name}"` });
  }

  const rows = [];
  const rejected = [];
  if (!csv.body.length) add('error', 'catalog_empty', {});
  if (schema.missing.length === 0) {
    for (const rec of csv.body) {
      const f = rec.fields;
      if (f.length !== csv.header.length) {
        rejected.push({ line: rec.line, reason: 'field_count', detail: `${f.length} of ${csv.header.length}` });
        continue;
      }
      const get = (key) => (key in schema.index ? f[schema.index[key]] : '');
      const physical = toInt(get('physicalCdefId'));
      const logical = toInt(get('logicalMotionId'));
      if (physical === null || logical === null) {
        rejected.push({ line: rec.line, reason: 'not_integer', detail: `cdef=${get('physicalCdefId')} motion=${get('logicalMotionId')}` });
        continue;
      }
      const duration = toInt(get('durationFrames'));
      const cast = toInt(get('castCount'));
      const entryIndex = toInt(get('csaEntryIndex'));
      const vectorIndex = toInt(get('csaVectorIndex'));
      const hashText = get('csaPathHash');
      rows.push({
        line: rec.line,
        physicalCdefId: physical,
        logicalMotionId: logical,
        durationFrames: duration,
        castCount: cast,
        category: get('category').trim(),
        variant: get('variant').trim(),
        castShape: get('castShape').trim(),
        label: get('label'),
        source: get('source').trim(),
        mappingKind: get('mappingKind').trim(),
        csaPathHash: hashText ? parseHex64(hashText) : null,
        csaPathHashText: hashText.trim(),
        csaEntryIndex: entryIndex,
        csaVectorIndex: vectorIndex,
      });
    }
  }
  for (const r of rejected) add('warn', 'row_rejected', { line: r.line, detail: `${r.reason}: ${r.detail}` });

  const catalog = {
    sha256,
    bytes: buffer.length,
    header: csv.header,
    schema,
    rows,
    rejected,
    diagnostics,
    stats: statsFor(rows),
  };
  validate(catalog, opts);
  return catalog;
}

function statsFor(rows) {
  const logical = new Set();
  const category = new Map();
  let endEqDuration = 0;
  let castZero = 0;
  for (const r of rows) {
    logical.add(r.logicalMotionId);
    category.set(r.category, (category.get(r.category) || 0) + 1);
    if (r.durationFrames !== null) {
      const end = null; // end_frame is folded into durationFrames by the schema
      void end;
    }
    if (r.castCount === 0) castZero += 1;
    if (r.durationFrames !== null) endEqDuration += 1;
  }
  return {
    rows: rows.length,
    logicalCutscenes: logical.size,
    rejected: 0,
    castZeroRows: castZero,
    categories: Object.fromEntries([...category.entries()].sort()),
    rowsWithDuration: endEqDuration,
  };
}

function validate(catalog, options) {
  const opts = options || {};
  const add = (severity, code, extra) => catalog.diagnostics.push(Object.assign({ severity, code }, extra || {}));
  const rows = catalog.rows;

  // 1. physical id = phase * 100000 + motion id
  const phaseViolations = [];
  for (const r of rows) {
    const phase = Math.floor(r.physicalCdefId / PHASE_STRIDE);
    const expected = phase * PHASE_STRIDE + r.logicalMotionId;
    if (r.physicalCdefId !== expected) {
      // A redirect record serves a different logical scene from its owner slot.
      if (r.mappingKind === 'explicit_redirect') continue;
      phaseViolations.push({ line: r.line, detail: `cdef ${r.physicalCdefId} != ${phase}*100000+${r.logicalMotionId}` });
    }
    if (phase < PHASE_BASE || phase >= PHASE_BASE + PHASE_COUNT) {
      add('warn', 'phase_out_of_range', { line: r.line, detail: `phase ${phase}` });
    }
  }
  for (const v of phaseViolations.slice(0, 20)) add('error', 'cdef_phase_rule', v);
  if (phaseViolations.length > 20) add('error', 'cdef_phase_rule', { detail: `... and ${phaseViolations.length - 20} more` });

  // 2. the CSA identity column must agree with the FNV-1a64 rule when present
  let hashChecked = 0;
  for (const r of rows) {
    if (r.csaPathHash === null) continue;
    hashChecked += 1;
    const expected = csaIdForMotion(r.logicalMotionId);
    if (r.csaPathHash !== expected) {
      add('error', 'csa_hash_mismatch', { line: r.line, detail: `${hex64(r.csaPathHash)} != ${hex64(expected)} for motion ${r.logicalMotionId}` });
    }
  }
  if (hashChecked && hashChecked < rows.length) {
    add('info', 'csa_hash_partial', { detail: `${hashChecked} of ${rows.length} rows carry a hash` });
  }

  // 3. physical ids must be unique unless a redirect reuses a donor slot
  const byCdef = new Map();
  for (const r of rows) {
    const prev = byCdef.get(r.physicalCdefId);
    if (!prev) {
      byCdef.set(r.physicalCdefId, r);
      continue;
    }
    const redirected = r.mappingKind === 'explicit_redirect' || prev.mappingKind === 'explicit_redirect';
    if (!redirected) {
      add('error', 'cdef_duplicate', { line: r.line, detail: `${r.physicalCdefId} also on line ${prev.line} (motions ${prev.logicalMotionId}/${r.logicalMotionId})` });
    } else {
      add('info', 'cdef_redirect_reuse', { line: r.line, detail: `${r.physicalCdefId} donor slot serves motion ${r.logicalMotionId}` });
    }
  }

  // 4. per logical scene the phase vector must be dense 0..n-1 and share one CSA entry
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.logicalMotionId)) groups.set(r.logicalMotionId, []);
    groups.get(r.logicalMotionId).push(r);
  }
  let vectorOk = 0;
  let vectorBad = 0;
  for (const [motion, members] of groups) {
    const idx = members.map((r) => r.csaVectorIndex).filter((v) => v !== null);
    if (idx.length && idx.length === members.length) {
      const sorted = [...idx].sort((a, b) => a - b);
      const dense = sorted.every((v, i) => v === i);
      if (dense) vectorOk += 1;
      else {
        vectorBad += 1;
        add('warn', 'vector_index_gap', { detail: `motion ${motion}: [${sorted.join(',')}]` });
      }
    }
    const entries = new Set(members.map((r) => r.csaEntryIndex).filter((v) => v !== null));
    if (entries.size > 1) {
      add('error', 'entry_index_split', { detail: `motion ${motion} maps to ${entries.size} CSA entries` });
    }
    const hashes = new Set(members.map((r) => r.csaPathHashText).filter((v) => v));
    if (hashes.size > 1) {
      add('error', 'hash_split', { detail: `motion ${motion} has ${hashes.size} path hashes` });
    }
  }

  // 5. value domains
  for (const r of rows) {
    if (r.castCount === 0) add('info', 'cast_count_zero', { line: r.line, detail: `motion ${r.logicalMotionId}` });
    if (r.castCount !== null && (r.castCount < 0 || r.castCount > 12)) add('warn', 'cast_count_range', { line: r.line, detail: `${r.castCount}` });
    if (r.durationFrames !== null && r.durationFrames <= 0) add('error', 'duration_not_positive', { line: r.line, detail: `${r.durationFrames}` });
    if (r.category && !KNOWN_CATEGORIES.includes(r.category)) add('warn', 'category_unknown', { line: r.line, detail: r.category });
    if (r.mappingKind && !KNOWN_MAPPING_KINDS.includes(r.mappingKind)) add('warn', 'mapping_kind_unknown', { line: r.line, detail: r.mappingKind });
  }

  catalog.stats.logicalCutscenes = groups.size;
  catalog.stats.rejected = catalog.rejected.length;
  catalog.stats.vectorGroupsOk = vectorOk;
  catalog.stats.vectorGroupsGap = vectorBad;
  catalog.stats.hashChecked = hashChecked;

  // 6. optional build profile: counts and digest are expectations supplied by the
  // caller, never hardcoded here, so the same checker works across game builds.
  if (opts.expected) {
    const e = opts.expected;
    if (Number.isInteger(e.rows) && e.rows !== catalog.stats.rows) add('error', 'profile_rows', { detail: `${catalog.stats.rows} != ${e.rows}` });
    if (Number.isInteger(e.logical) && e.logical !== catalog.stats.logicalCutscenes) add('error', 'profile_logical', { detail: `${catalog.stats.logicalCutscenes} != ${e.logical}` });
    if (e.sha256 && String(e.sha256).toUpperCase() !== catalog.sha256) add('error', 'profile_sha256', { detail: `${catalog.sha256} != ${String(e.sha256).toUpperCase()}` });
  }
  return catalog;
}

function countBy(catalog, severity) {
  return catalog.diagnostics.filter((d) => d.severity === severity).length;
}

// Motion-id lookup, the order the reference Theatre uses: one logical scene can own
// several physical records (the cast-phase vector), so resolution returns all of them.
function resolveByMotion(catalog, motionId) {
  return catalog.rows.filter((r) => r.logicalMotionId === motionId);
}

function resolveByPhysical(catalog, cdefId) {
  return catalog.rows.filter((r) => r.physicalCdefId === cdefId);
}

module.exports = {
  FIELDS,
  KNOWN_CATEGORIES,
  KNOWN_MAPPING_KINDS,
  PHASE_BASE,
  PHASE_STRIDE,
  parseCsv,
  resolveSchema,
  loadCatalog,
  validate,
  countBy,
  resolveByMotion,
  resolveByPhysical,
  fnv1a64,
  csaPathFor,
  csaIdForMotion,
  hex64,
  parseHex64,
  cryptoDigest,
};

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const [cmd, file, ...rest] = process.argv.slice(2);
  const usage = [
    'usage:',
    '  node catalog.js inspect  <catalog.csv> [--json]',
    '  node catalog.js validate <catalog.csv> [--profile <expect.json>] [--json] [--max-errors N]',
    '  node catalog.js resolve  <catalog.csv> --motion <id> | --cdef <id> [--json]',
    '  node catalog.js hash     <motionId>',
    '',
    'profile JSON: { "rows": 8474, "logical": 3618, "sha256": "..." }',
    'exit codes: 0 ok, 1 validation errors, 2 usage/IO error',
  ].join('\n');
  const flag = (name) => {
    const i = rest.indexOf(name);
    return i >= 0 ? (rest[i + 1] || true) : null;
  };
  const wantJson = rest.includes('--json');
  if (!cmd || !file) {
    console.error(usage);
    process.exit(2);
  }
  try {
    if (cmd === 'hash') {
      const id = Number(file);
      console.log(hex64(csaIdForMotion(id)));
      process.exit(0);
    }
    const profilePath = flag('--profile');
    let expected = null;
    if (profilePath) expected = JSON.parse(fs.readFileSync(String(profilePath), 'utf8'));
    const buffer = fs.readFileSync(path.resolve(file));
    const catalog = loadCatalog(buffer, { expected });
    const errors = countBy(catalog, 'error');
    const warns = countBy(catalog, 'warn');
    if (cmd === 'resolve') {
      const motion = flag('--motion');
      const cdef = flag('--cdef');
      if (motion === null && cdef === null) {
        console.error('resolve needs --motion <id> or --cdef <id>');
        process.exit(2);
      }
      const hits = motion !== null ? resolveByMotion(catalog, Number(motion)) : resolveByPhysical(catalog, Number(cdef));
      if (wantJson) console.log(JSON.stringify(hits, (k, v) => (typeof v === 'bigint' ? hex64(v) : v), 2));
      else {
        for (const r of hits) {
          console.log(`motion ${r.logicalMotionId} -> cdef ${r.physicalCdefId} [${r.mappingKind}] ${r.category}/${r.variant}/${r.castShape} cast=${r.castCount} frames=${r.durationFrames} csa=${r.csaPathHashText} vec=${r.csaVectorIndex}`);
        }
        if (!hits.length) console.log('no entry');
      }
      process.exit(hits.length ? 0 : 1);
    }
    const maxErrors = Number(flag('--max-errors') || 40);
    if (wantJson) {
      const out = {
        sha256: catalog.sha256,
        bytes: catalog.bytes,
        stats: catalog.stats,
        schema: { used: catalog.schema.used, missing: catalog.schema.missing },
        errors,
        warnings: warns,
        diagnostics: catalog.diagnostics.slice(0, maxErrors),
      };
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`file     ${path.basename(file)}`);
      console.log(`sha256   ${catalog.sha256}`);
      console.log(`rows     ${catalog.stats.rows} (rejected ${catalog.stats.rejected})`);
      console.log(`logical  ${catalog.stats.logicalCutscenes}`);
      console.log(`vector   ${catalog.stats.vectorGroupsOk} dense groups, ${catalog.stats.vectorGroupsGap} with gaps`);
      console.log(`errors   ${errors}   warnings ${warns}`);
      for (const d of catalog.diagnostics.slice(0, maxErrors)) {
        console.log(`  ${d.severity.toUpperCase()} ${d.code}${d.line ? ` line ${d.line}` : ''}${d.detail ? ` — ${d.detail}` : ''}`);
      }
    }
    process.exit(cmd === 'validate' && errors ? 1 : 0);
  } catch (err) {
    console.error(String(err && err.message ? err.message : err));
    process.exit(2);
  }
}
