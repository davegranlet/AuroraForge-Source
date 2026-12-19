'use strict';

// Aurora Forge - audio slot registry reader/validator.
//
// A "slot registry" is the `custom_data_<category>.xml` list that ships beside a
// custom Wwise AKPK package. It reserves a span of Wwise sound ids and gives each
// id a human-readable slot name. The numeric `id` attribute is the Wwise sound id;
// the `name` attribute encodes the slot id, the announcer voice and the line index
// (see SPEC.md). The matching package carries one WEM per sound id.
//
// This module is a cleanroom implementation from the observed format. It never
// writes to the input set and never copies input content.
//
// Public API:
//   CATEGORY_SPECS        category table (format facts, not content)
//   parseSoundRegistryXml text -> { format, rows, errors, warnings }
//   parseSlotName         name -> { slot, voice, voiceName, lineText } | null
//   expectedSoundId       (category, slot, voice, line) -> id
//   renderSoundRegistry   rows -> canonical XML text (byte-exact for the observed format)
//   validateSlotRegistry  { categories, xml, packages } -> report
//   formatHumanReport     report -> string

const SCHEMA = 'aurora-forge/audio-slot-registry-report/v1';
const MAX_FINDINGS = 100;

// Category profiles. Every number here is a measured format fact (see SPEC.md),
// not content copied from the input. `file` is the registry file name, `package`
// is the AKPK package that carries the audio, `base` is the first Wwise sound id
// of the span, `slotBase` is the slot id stored at `base`, `slotCount` is the
// number of slots, `voices` is the announcer count, `linesPerVoice` is the number
// of scripted lines per voice, and `span = voices * linesPerVoice`.
const CATEGORY_SPECS = [
  {
    key: 'belt',
    file: 'custom_data_belts.xml',
    package: 'Custom_RingAnnouncer_BS.pck',
    base: 1097000000,
    slotBase: 200,
    slotCount: 200,
    voices: 2,
    linesPerVoice: 17,
    slotLabel: 'RA_ID',
    voiceNames: ['Mike Rome', 'Alicia Taylor']
  },
  {
    key: 'team',
    file: 'custom_data_teams.xml',
    package: 'Custom_RingAnnouncer_TS.pck',
    base: 1098000000,
    slotBase: 9500,
    slotCount: 200,
    voices: 2,
    linesPerVoice: 2,
    slotLabel: 'RA_ID',
    voiceNames: ['Mike Rome', 'Alicia Taylor']
  },
  {
    key: 'hometown',
    file: 'custom_data_hometown.xml',
    package: 'Custom_RingAnnouncer_HS.pck',
    base: 1099000000,
    slotBase: 1000,
    slotCount: 200,
    voices: 2,
    linesPerVoice: 1,
    slotLabel: 'RA_ID',
    voiceNames: ['Mike Rome', 'Alicia Taylor']
  },
  {
    key: 'voiceover',
    file: 'custom_data_game_mode.xml',
    package: 'Custom_VoiceOver.pck',
    base: 1085000000,
    slotBase: 0,
    slotCount: 200,
    voices: 1,
    linesPerVoice: 1,
    slotLabel: 'VOICEOVER',
    voiceNames: []
  },
  {
    key: 'sfx',
    file: 'custom_data_sfx.xml',
    package: 'Custom_SFX.pck',
    base: 1090000000,
    slotBase: 0,
    slotCount: 500,
    voices: 1,
    linesPerVoice: 1,
    slotLabel: 'SFX',
    voiceNames: []
  }
];

function categorySpan(category) {
  return category.voices * category.linesPerVoice;
}

function expectedSoundId(category, slot, voice, line) {
  return category.base + (slot - category.slotBase) * categorySpan(category) + voice * category.linesPerVoice + line;
}

function expectedIdRange(category) {
  return [category.base, category.base + category.slotCount * categorySpan(category) - 1];
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeXmlAttribute(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Parses the restricted `<sounds>` list. The observed format is line-oriented:
//   <sounds>\n
//     <sound id="N" name="..." />\n   (one per line, two-space indent)
//   </sounds>\n
// UTF-8 without BOM, LF endings, no XML declaration, double-quoted attributes,
// attribute order id then name, self-closing tag with a space before `/>`.
// The parser reports deviations instead of silently repairing them.
function parseSoundRegistryXml(text, options = {}) {
  const file = options.file || null;
  const errors = [];
  const warnings = [];
  const format = {
    bom: false,
    crlf: false,
    declaration: null,
    indent: null,
    trailingNewline: false
  };

  if (typeof text !== 'string') {
    return { file, format, rows: [], errors: ['file is not text'], warnings };
  }
  let body = text;
  if (body.charCodeAt(0) === 0xFEFF) {
    format.bom = true;
    body = body.slice(1);
    warnings.push('file starts with a UTF-8 BOM');
  }
  if (body.includes('\r\n')) {
    format.crlf = true;
    warnings.push('file uses CRLF line endings');
  }
  if (body.includes('\r')) {
    warnings.push('file contains bare CR characters');
  }
  const normalized = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length && lines[lines.length - 1] === '') {
    format.trailingNewline = true;
    lines.pop();
  }

  let cursor = 0;
  const firstLine = lines[0] == null ? '' : lines[0];
  if (/^\s*<\?xml\b/.test(firstLine)) {
    format.declaration = firstLine.trim();
    warnings.push('file carries an XML declaration');
    cursor = 1;
  }
  const content = lines.slice(cursor);
  if (!content.length) {
    errors.push('file is empty');
    return { file, format, rows: [], errors, warnings };
  }
  if (!/^\s*<sounds>\s*$/.test(content[0])) {
    errors.push(`root element is not <sounds> (found ${content[0].trim().slice(0, 40)})`);
  }
  if (!/^\s*<\/sounds>\s*$/.test(content[content.length - 1])) {
    errors.push(`closing element is not </sounds> (found ${content[content.length - 1].trim().slice(0, 40)})`);
  }

  const rows = [];
  const rowPattern = /^(\s*)<sound\s+([^>]*?)\s*\/>\s*$/;
  const attrPattern = /([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g;
  const bodyLines = content.slice(1, -1);
  for (let index = 0; index < bodyLines.length; index += 1) {
    const line = bodyLines[index];
    if (line.trim() === '') {
      errors.push(`line ${index + 2}: blank line inside <sounds>`);
      continue;
    }
    const match = rowPattern.exec(line);
    if (!match) {
      errors.push(`line ${index + 2}: not a self-closing <sound ... /> row`);
      continue;
    }
    const indent = match[1];
    if (format.indent === null) format.indent = indent;
    else if (format.indent !== indent) warnings.push(`line ${index + 2}: indent ${JSON.stringify(indent)} differs from ${JSON.stringify(format.indent)}`);

    const attrs = {};
    const duplicates = [];
    let attr;
    attrPattern.lastIndex = 0;
    while ((attr = attrPattern.exec(match[2])) !== null) {
      const name = attr[1];
      if (Object.prototype.hasOwnProperty.call(attrs, name)) duplicates.push(name);
      attrs[name] = attr[2];
    }
    if (duplicates.length) errors.push(`line ${index + 2}: duplicate attribute(s) ${[...new Set(duplicates)].join(', ')}`);
    const extra = Object.keys(attrs).filter((name) => name !== 'id' && name !== 'name');
    if (extra.length) errors.push(`line ${index + 2}: unexpected attribute(s) ${extra.join(', ')}`);
    if (!Object.prototype.hasOwnProperty.call(attrs, 'id')) errors.push(`line ${index + 2}: missing id attribute`);
    if (!Object.prototype.hasOwnProperty.call(attrs, 'name')) errors.push(`line ${index + 2}: missing name attribute`);
    if (Object.prototype.hasOwnProperty.call(attrs, 'id')) {
      if (!/^\d+$/.test(attrs.id)) errors.push(`line ${index + 2}: id is not a decimal integer`);
      else if (!Number.isSafeInteger(Number(attrs.id))) errors.push(`line ${index + 2}: id is outside the safe integer range`);
      else rows.push({ id: Number(attrs.id), name: attrs.name == null ? '' : attrs.name });
    }
  }

  return { file, format, rows, errors, warnings };
}

// Parses the slot name grammar. Multi-voice categories use
//   <slotLabel> <slot> (<voiceName>) <lineText>
// single-voice categories use
//   <slotLabel> <slot>
// Returns null when the name does not match. An unknown voice name yields
// { slot, voice: null, voiceName, lineText } so the caller can report it.
function parseSlotName(name, category) {
  if (typeof name !== 'string' || name === '') return null;
  const multi = category.voices > 1;
  const pattern = multi
    ? new RegExp(`^${escapeRegExp(category.slotLabel)} (\\d+) \\(([^)]+)\\) (.*)$`)
    : new RegExp(`^${escapeRegExp(category.slotLabel)} (\\d+)$`);
  const match = pattern.exec(name);
  if (!match) return null;
  const slot = Number(match[1]);
  if (!Number.isSafeInteger(slot) || slot < 0) return null;
  if (!multi) return { slot, voice: 0, voiceName: null, lineText: null };
  const voiceName = match[2];
  const voice = category.voiceNames.findIndex((entry) => entry.toLowerCase() === voiceName.toLowerCase());
  return { slot, voice: voice < 0 ? null : voice, voiceName, lineText: match[3] };
}

// Canonical renderer. Reproduces the observed byte format exactly, so a
// parse -> render round trip is lossless for well-formed input files.
function renderSoundRegistry(rows) {
  const lines = ['<sounds>'];
  for (const row of rows) {
    lines.push(`  <sound id="${row.id}" name="${escapeXmlAttribute(row.name)}" />`);
  }
  lines.push('  </sounds>');
  return `${lines.join('\n')}\n`;
}

function cap(items, limit = MAX_FINDINGS) {
  const list = Array.isArray(items) ? items : [];
  return { count: list.length, items: list.slice(0, limit), truncated: list.length > limit };
}

function findDuplicates(values) {
  const seen = new Set();
  const found = new Set();
  for (const value of values) {
    if (seen.has(value)) found.add(value);
    seen.add(value);
  }
  return [...found].sort((a, b) => a - b);
}

// Returns [{ from, to, missing }] for every hole in an integer sequence.
function findGaps(values) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const gaps = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (current !== previous + 1) gaps.push({ from: previous, to: current, missing: current - previous - 1 });
  }
  return gaps;
}

function minMax(values) {
  if (!values.length) return { min: null, max: null };
  let min = values[0];
  let max = values[0];
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

// Validates a set of slot registries against their packages.
//   xml:      { [categoryKey]: { file, text } }
//   packages: { [packageName]: { file, valid, errors, soundIds } }
function validateSlotRegistry(options = {}) {
  const categories = Array.isArray(options.categories) ? options.categories : CATEGORY_SPECS;
  const xml = options.xml && typeof options.xml === 'object' ? options.xml : {};
  const packages = options.packages && typeof options.packages === 'object' ? options.packages : {};
  const root = options.root || null;

  const report = {
    schema: SCHEMA,
    root,
    valid: false,
    categories: [],
    collisions: { duplicateIdsAcrossCategories: [], overlappingSpans: [] },
    summary: { categories: 0, rows: 0, packages: 0, errors: 0, warnings: 0 }
  };
  const errorMessages = [];
  const warningMessages = [];
  const idOwners = new Map();
  const spans = [];

  const noteError = (message) => { errorMessages.push(message); };
  const noteWarning = (message) => { warningMessages.push(message); };

  for (const category of categories) {
    const [expectedMin, expectedMax] = expectedIdRange(category);
    const categoryReport = {
      key: category.key,
      file: category.file,
      package: category.package,
      present: false,
      ok: false,
      rows: 0,
      slots: 0,
      idMin: null,
      idMax: null,
      expectedIdMin: expectedMin,
      expectedIdMax: expectedMax,
      format: null,
      parseErrors: [],
      warnings: [],
      duplicateIds: cap([]),
      idGaps: cap([]),
      slotGaps: cap([]),
      nameErrors: cap([]),
      formulaMismatches: cap([]),
      packages: [],
      references: { declaredNotPackaged: cap([]), packagedNotDeclared: cap([]) }
    };
    report.categories.push(categoryReport);
    spans.push({ key: category.key, base: expectedMin, end: expectedMax });

    const entry = xml[category.key];
    if (!entry || typeof entry.text !== 'string') {
      categoryReport.parseErrors.push('xml-missing');
      noteError(`${category.key}: registry ${category.file} is missing`);
      continue;
    }
    categoryReport.present = true;
    const parsed = parseSoundRegistryXml(entry.text, { file: entry.file || category.file });
    categoryReport.format = parsed.format;
    categoryReport.rows = parsed.rows.length;
    categoryReport.parseErrors = parsed.errors.slice();
    categoryReport.warnings = parsed.warnings.slice();
    for (const message of parsed.errors) noteError(`${category.key}: ${message}`);
    for (const message of parsed.warnings) noteWarning(`${category.key}: ${message}`);

    const ids = parsed.rows.map((row) => row.id);
    const range = minMax(ids);
    categoryReport.idMin = range.min;
    categoryReport.idMax = range.max;
    categoryReport.duplicateIds = cap(findDuplicates(ids));
    categoryReport.idGaps = cap(findGaps(ids));
    for (const id of categoryReport.duplicateIds.items) noteError(`${category.key}: duplicate sound id ${id}`);
    for (const gap of categoryReport.idGaps.items) noteError(`${category.key}: ${gap.missing} missing id(s) between ${gap.from} and ${gap.to}`);
    for (const id of ids) {
      if (!idOwners.has(id)) idOwners.set(id, []);
      idOwners.get(id).push(category.key);
    }
    if (ids.length && (range.min !== expectedMin || range.max !== expectedMax)) {
      noteError(`${category.key}: id range ${range.min}..${range.max}, expected ${expectedMin}..${expectedMax}`);
    }

    // Name grammar and slot -> id formula.
    const groups = new Map();
    parsed.rows.forEach((row, index) => {
      const parsedName = parseSlotName(row.name, category);
      if (!parsedName) {
        categoryReport.nameErrors.items.push({ index, id: row.id, name: row.name, reason: 'name-does-not-match-category-grammar' });
        return;
      }
      if (parsedName.voice === null) {
        categoryReport.nameErrors.items.push({ index, id: row.id, name: row.name, reason: `unknown-voice-name:${parsedName.voiceName}` });
        return;
      }
      if (!groups.has(parsedName.slot)) groups.set(parsedName.slot, new Map());
      const voiceMap = groups.get(parsedName.slot);
      if (!voiceMap.has(parsedName.voice)) voiceMap.set(parsedName.voice, []);
      voiceMap.get(parsedName.voice).push({ index, id: row.id, name: row.name, lineText: parsedName.lineText });
    });
    categoryReport.nameErrors.count = categoryReport.nameErrors.items.length;
    for (const error of categoryReport.nameErrors.items) {
      noteError(`${category.key}: row ${error.index} (${error.name}): ${error.reason}`);
    }

    categoryReport.slots = groups.size;
    const slotNumbers = [...groups.keys()].sort((a, b) => a - b);
    categoryReport.slotGaps = cap(findGaps(slotNumbers));
    for (const slot of slotNumbers) {
      if (slot < category.slotBase || slot >= category.slotBase + category.slotCount) {
        noteError(`${category.key}: slot ${slot} is outside ${category.slotBase}..${category.slotBase + category.slotCount - 1}`);
      }
    }
    for (const gap of categoryReport.slotGaps.items) {
      noteError(`${category.key}: ${gap.missing} missing slot(s) between ${gap.from} and ${gap.to}`);
    }

    for (const [slot, voiceMap] of groups) {
      if (voiceMap.size !== category.voices) {
        categoryReport.nameErrors.items.push({ slot, reason: 'wrong-voice-count', expected: category.voices, actual: voiceMap.size });
      }
      for (const [voice, rows] of voiceMap) {
        if (rows.length !== category.linesPerVoice) {
          categoryReport.nameErrors.items.push({ slot, voice, reason: 'wrong-line-count', expected: category.linesPerVoice, actual: rows.length });
        }
        rows.forEach((row, line) => {
          const expected = expectedSoundId(category, slot, voice, line);
          if (row.id !== expected) {
            categoryReport.formulaMismatches.items.push({ index: row.index, id: row.id, expected, slot, voice, line, name: row.name });
          }
        });
      }
    }
    categoryReport.nameErrors = cap(categoryReport.nameErrors.items);
    categoryReport.formulaMismatches = cap(categoryReport.formulaMismatches.items);
    for (const mismatch of categoryReport.formulaMismatches.items) {
      noteError(`${category.key}: row ${mismatch.index} id ${mismatch.id} does not match slot ${mismatch.slot} voice ${mismatch.voice} line ${mismatch.line} (expected ${mismatch.expected})`);
    }
    for (const error of categoryReport.nameErrors.items) {
      if (error.reason === 'wrong-voice-count' || error.reason === 'wrong-line-count') {
        noteError(`${category.key}: slot ${error.slot}: ${error.reason} (expected ${error.expected}, actual ${error.actual})`);
      }
    }

    // Package cross-reference.
    const packageReport = packages[category.package];
    if (!packageReport) {
      categoryReport.parseErrors.push('package-missing');
      noteError(`${category.key}: package ${category.package} is missing`);
    } else {
      const soundIds = Array.isArray(packageReport.soundIds) ? packageReport.soundIds : [];
      const packageRange = minMax(soundIds);
      const packageSummary = {
        name: category.package,
        file: packageReport.file || null,
        present: true,
        valid: Boolean(packageReport.valid),
        errors: Array.isArray(packageReport.errors) ? packageReport.errors.slice() : [],
        soundCount: soundIds.length,
        idMin: packageRange.min,
        idMax: packageRange.max,
        duplicateIds: cap(findDuplicates(soundIds)),
        idGaps: cap(findGaps(soundIds))
      };
      categoryReport.packages.push(packageSummary);
      report.summary.packages += 1;
      if (!packageSummary.valid) noteError(`${category.package}: package is not a valid AKPK (${packageSummary.errors.join('; ')})`);
      for (const id of packageSummary.duplicateIds.items) noteError(`${category.package}: duplicate sound id ${id}`);
      for (const gap of packageSummary.idGaps.items) noteError(`${category.package}: ${gap.missing} missing id(s) between ${gap.from} and ${gap.to}`);
      if (soundIds.length && (packageRange.min !== expectedMin || packageRange.max !== expectedMax)) {
        noteError(`${category.package}: id range ${packageRange.min}..${packageRange.max}, expected ${expectedMin}..${expectedMax}`);
      }

      const xmlIds = new Set(ids);
      const packageIds = new Set(soundIds);
      const declaredNotPackaged = ids.filter((id) => !packageIds.has(id));
      const packagedNotDeclared = soundIds.filter((id) => !xmlIds.has(id));
      categoryReport.references.declaredNotPackaged = cap(declaredNotPackaged);
      categoryReport.references.packagedNotDeclared = cap(packagedNotDeclared);
      for (const id of categoryReport.references.declaredNotPackaged.items) {
        noteError(`${category.key}: registered id ${id} has no audio in ${category.package}`);
      }
      for (const id of categoryReport.references.packagedNotDeclared.items) {
        noteError(`${category.package}: audio id ${id} is not registered in ${category.file}`);
      }
    }
  }

  // Cross-category collisions.
  for (const [id, owners] of idOwners) {
    if (owners.length > 1) report.collisions.duplicateIdsAcrossCategories.push({ id, categories: [...new Set(owners)].sort() });
  }
  report.collisions.duplicateIdsAcrossCategories.sort((a, b) => a.id - b.id);
  for (const collision of report.collisions.duplicateIdsAcrossCategories) {
    noteError(`sound id ${collision.id} is registered in multiple categories: ${collision.categories.join(', ')}`);
  }
  for (let i = 0; i < spans.length; i += 1) {
    for (let j = i + 1; j < spans.length; j += 1) {
      const a = spans[i];
      const b = spans[j];
      if (a.base <= b.end && b.base <= a.end) {
        report.collisions.overlappingSpans.push({ a: a.key, b: b.key, aRange: [a.base, a.end], bRange: [b.base, b.end] });
        noteError(`category spans overlap: ${a.key} ${a.base}..${a.end} and ${b.key} ${b.base}..${b.end}`);
      }
    }
  }

  for (const categoryReport of report.categories) {
    categoryReport.ok = categoryReport.parseErrors.length === 0
      && categoryReport.duplicateIds.count === 0
      && categoryReport.idGaps.count === 0
      && categoryReport.slotGaps.count === 0
      && categoryReport.nameErrors.count === 0
      && categoryReport.formulaMismatches.count === 0
      && categoryReport.references.declaredNotPackaged.count === 0
      && categoryReport.references.packagedNotDeclared.count === 0
      && categoryReport.packages.every((pkg) => pkg.valid && pkg.duplicateIds.count === 0 && pkg.idGaps.count === 0);
  }

  report.summary.categories = report.categories.length;
  report.summary.rows = report.categories.reduce((sum, category) => sum + category.rows, 0);
  report.summary.errors = errorMessages.length;
  report.summary.warnings = warningMessages.length;
  report.errors = errorMessages;
  report.warnings = warningMessages;
  report.valid = errorMessages.length === 0;
  return report;
}

function formatHumanReport(report) {
  const lines = [];
  lines.push(`audio slot registry: ${report.valid ? 'VALID' : 'INVALID'} (schema ${report.schema})`);
  for (const category of report.categories) {
    const pkg = category.packages.map((entry) => `${entry.name}=${entry.soundCount}`).join(', ') || 'none';
    lines.push(`  ${category.key}: rows=${category.rows} slots=${category.slots} ids=${category.idMin}..${category.idMax} expected=${category.expectedIdMin}..${category.expectedIdMax} packages=${pkg} ok=${category.ok}`);
  }
  if (report.collisions.duplicateIdsAcrossCategories.length) {
    lines.push(`  cross-category duplicate ids: ${report.collisions.duplicateIdsAcrossCategories.map((item) => `${item.id} (${item.categories.join('+')})`).join(', ')}`);
  }
  if (report.collisions.overlappingSpans.length) {
    lines.push(`  overlapping category spans: ${report.collisions.overlappingSpans.map((item) => `${item.a}/${item.b}`).join(', ')}`);
  }
  for (const message of report.errors) lines.push(`  [error] ${message}`);
  for (const message of report.warnings) lines.push(`  [warning] ${message}`);
  return lines.join('\n');
}

module.exports = {
  SCHEMA,
  CATEGORY_SPECS,
  categorySpan,
  expectedSoundId,
  expectedIdRange,
  parseSoundRegistryXml,
  parseSlotName,
  renderSoundRegistry,
  validateSlotRegistry,
  formatHumanReport
};
