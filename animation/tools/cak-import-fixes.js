'use strict';
// Turns a CAK import rejection into a plain-language explanation and, when the
// repository really carries the capability, a concrete fix plan.
//
// Advisory only: nothing here writes files, touches mods\, or edits a manifest.
// Every fix names an existing Aurora Forge operation (cak-foundry readers and
// archive-repackager.buildCak). If the rejection does not carry enough evidence
// for a repair, the answer is fixable:false with the missing evidence stated.
//
// Input:  classify({ file, error, bytes, header, evidence? })
//   file     archive basename/path reported by the scanner (optional)
//   error    reason string from the scanner or from cak_validator / cak-reader
//   bytes    archive size in bytes (number)
//   header   optional magic evidence: Buffer/Uint8Array of the first >=8 bytes,
//            { magic, major, minor } | { magic, version }, or the 21-word
//            catalogue header returned by cak-foundry cak-reader.openArchive()
//   evidence optional structured facts: { sourceFolder, intendedName,
//            originalName, identicalDuplicate, otherMod, table, conflict }
// Output: { code, plain, fixable, fix, why }  — JSON-serialisable, UI-ready.

const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024 * 1024; // cak_validator.cpp hard cap
const MAX_FILES = 2000000;                        // cak_validator.cpp header cap
const MAX_FOLDERS = 1000000;
const TARGET_MAJOR = 9;
const TARGET_MINOR = 9;

const CODES = Object.freeze([
  'not-a-cak',
  'older-generation',
  'newer-generation',
  'truncated',
  'catalog-names',
  'wrong-key',
  'oversized',
  'duplicate-name',
  'table-conflict',
  'unknown-rejection'
]);

const FIX_TOOLS = Object.freeze({
  rewrap: 'cak-foundry/electron/archive-repackager.js (buildCak) + cak-foundry/electron/cak-v93-backend.js or cak20-reader.js',
  rebake: 'cak-foundry/electron/archive-repackager.js (buildCak)'
});

const HINTS = Object.freeze([
  { code: 'duplicate-name', re: /duplicate\s+(?:archive|package|cak|mod|file)\s*(?:name|basename|entry)?|same\s+(?:archive|package|cak)\s+name|name\s+collision|already\s+uses\s+the\s+name/i },
  { code: 'table-conflict', re: /conflict|overrides\s+(?:a|the|an)\s+table|already\s+overrides|targets\s+(?:a|the)\s+table|another\s+mod\s+(?:already\s+)?(?:provides|overrides)/i },
  { code: 'catalog-names', re: /string table|name length|unterminated name|unreadable (?:catalog )?name|catalog names?|hash table has an unexpected size|unsafe offset|folder table ended|folder record is incomplete/i },
  { code: 'truncated', re: /ended before|ended early|incomplete|truncat|too small|could not read CAK header|short read|unexpected end/i },
  { code: 'wrong-key', re: /could not recognize this CAK catalog version|structural validation|wrong key|key mismatch|does not decode|decode key/i },
  { code: 'oversized', re: /too large|exceeds? .*(?:budget|limit)|larger than|over the .*budget|archive size|over budget/i },
  { code: 'not-a-cak', re: /not a (?:valid )?(?:cak|fdir)|unexpected CAK magic|choose one readable|invalid magic|magic\/version/i },
  // Newer is matched first so "FDIR v9.11 ... reader for older formats" cannot
  // be mistaken for the older-direction case.
  { code: 'newer-generation', re: /newer than|fdir v?(?:9\.(?:1\d|[2-9]\d)|(?:1\d|[2-9]\d+)\.\d+) is not yet supported|unsupported (?:catalog )?version/i },
  { code: 'older-generation', re: /older|previous|2k19|2k20|2k25|fdir v?(?:8\.\d|9\.3)|generation/i }
]);

const FOREIGN_MAGICS = Object.freeze({
  HSPC: 'a PAC archive',
  'DDS ': 'a DDS texture',
  PK: 'a ZIP archive',
  '{': 'JSON text',
  'OggS': 'an Ogg audio stream',
  FSB5: 'an FMOD sound bank'
});

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toSize(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.trunc(value);
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Math.trunc(Number(value));
  return null;
}

function basename(value) {
  return String(value || '').split(/[\\/]/).pop() || '';
}

function formatBytes(value) {
  if (value === null) return 'an unknown size';
  const units = ['bytes', 'KiB', 'MiB', 'GiB', 'TiB'];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return unit === 0 ? `${size} bytes` : `${size.toFixed(size >= 10 ? 0 : 1)} ${units[unit]}`;
}

function describeHeader(header) {
  const result = { magic: '', major: null, minor: null, words: null };
  if (!header) return result;

  if (header instanceof Uint8Array) {
    if (header.length >= 8) {
      result.magic = Buffer.from(header.subarray(0, 4)).toString('latin1');
      result.major = header[4];
      result.minor = header[5];
    }
    return result;
  }

  if (Array.isArray(header)) {
    // 21 words comes from cak-reader.openArchive().header; anything else is
    // treated as a raw prefix of the first bytes.
    if (header.length === 21 && header.every((value) => Number.isInteger(value) && value >= 0)) {
      result.words = header.slice();
      return result;
    }
    if (header.every((value) => Number.isInteger(value) && value >= 0 && value <= 0xff)) {
      return describeHeader(Uint8Array.from(header));
    }
  }

  if (isObject(header)) {
    if (typeof header.magic === 'string') result.magic = header.magic.replace(/\0/g, '');
    if (Number.isInteger(header.major)) result.major = header.major;
    if (Number.isInteger(header.minor)) result.minor = header.minor;
    if (result.minor === null && Number.isInteger(header.version)) {
      result.major = (header.version >> 8) & 0xff;
      result.minor = header.version & 0xff;
    }
    if (Array.isArray(header.words) && header.words.length === 21) result.words = header.words.slice();
    else if (Array.isArray(header.bytes) || header.bytes instanceof Uint8Array) return { ...describeHeader(header.bytes) };
  }
  return result;
}

function matchHint(error) {
  const text = String(error || '');
  if (!text) return '';
  for (const hint of HINTS) if (hint.re.test(text)) return hint.code;
  return '';
}

function generationLabel(major, minor) {
  if (major === 9 && minor === 3) return 'WWE 2K25 (FDIR 9.3)';
  if (major === 9) return `an earlier FDIR 9.${minor} archive`;
  if (major === 8) return `an older FDIR 8.${minor} archive`;
  if (major === 0 || major === 4) return `a WWE 2K19/2K20-era container (version ${major}.${minor})`;
  return `an older FDIR ${major}.${minor} archive`;
}

function rewrapFix() {
  return {
    summary: 'Re-wrap the older archive as a WWE 2K26 (FDIR 9.9) CAK with cak-foundry.',
    tool: FIX_TOOLS.rewrap,
    steps: [
      'Extract every payload from the source archive: cak20-reader.js for the WWE 2K19/2K20 container, cak-v93-backend.js for FDIR 8.3/9.3.',
      'Write the extracted files into a BakeMe folder that mirrors their exact Root paths (no renaming, no flattening).',
      'Bake with buildCak(bakeMeFolder, "<final-name>.cak") so the FDIR 9.9 catalogue and the name-derived archive key are both regenerated.',
      'Confirm with verifyCak() that every payload extracts byte-identically, then open the result in the 2K26 loader.'
    ],
    requires: ['a readable older catalogue so payloads can be extracted', 'the exact target Root paths in the BakeMe folder']
  };
}

function rebakeFix(intendedName, reason) {
  return {
    summary: `Rebuild the archive from its authoring folder${intendedName ? ` as "${intendedName}"` : ''}: ${reason}`,
    tool: FIX_TOOLS.rebake,
    steps: [
      intendedName
        ? `Bake with buildCak(sourceFolder, "${intendedName}") — the basename derives the archive key, so it must be the final deployed name.`
        : 'Bake with buildCak(sourceFolder, "<final-name>.cak") using the name the mod will keep in the manifest.',
      'Do not copy or rename an already-baked CAK: renaming changes the derived key.',
      'Run verifyCak() and check that it reports payloadVerified:true before adding the file to the manifest.'
    ],
    requires: ['the BakeMe/source folder with the real Root paths', 'the final .cak basename']
  };
}

function build(code, plain, why, fix = null) {
  return { code, plain, fixable: Boolean(fix), fix, why };
}

function classify(input = {}) {
  const source = isObject(input) ? input : {};
  const evidence = isObject(source.evidence) ? source.evidence : {};
  const size = toSize(source.bytes);
  const head = describeHeader(source.header);
  const errorText = typeof source.error === 'string'
    ? source.error
    : (source.error && typeof source.error.message === 'string' ? source.error.message : '');
  const hint = matchHint(errorText);
  const file = basename(source.file || source.name || evidence.file || evidence.archiveName);
  const sourceFolder = typeof evidence.sourceFolder === 'string' && evidence.sourceFolder.trim() ? evidence.sourceFolder.trim() : '';
  const intendedName = typeof evidence.intendedName === 'string' && evidence.intendedName.trim() ? evidence.intendedName.trim() : '';
  const otherMod = typeof evidence.otherMod === 'string' && evidence.otherMod.trim() ? evidence.otherMod.trim() : '';
  const table = typeof evidence.table === 'string' && evidence.table.trim() ? evidence.table.trim() : '';
  const magic = String(head.magic || '').replace(/\0/g, '').trim();

  // 1. Semantic rejections raised by the scanner itself: a valid archive that
  //    cannot co-exist with the current mod set. These are never repairable by
  //    touching the archive, so they are answered before any byte analysis.
  if (hint === 'duplicate-name') {
    const identical = evidence.identicalDuplicate === true || evidence.identical === true;
    if (identical) {
      return build('duplicate-name',
        `Another mod in the manifest already uses the name ${file ? `"${file}"` : 'this archive name'}. This file is the same archive, so only one copy is needed.`,
        'The two files hash identically, so dropping the redundant copy loses nothing and keeps the deployed basename (and therefore the derived archive key) unchanged.',
        {
          summary: 'Keep one copy; drop the redundant duplicate without renaming anything.',
          tool: 'mods\\ manifest (owner-edited)',
          steps: [
            'Confirm the two files are byte-identical (same SHA-256) before removing either one.',
            'Remove the redundant copy from the mods folder and leave exactly one manifest entry for that name.',
            'Do not rename the survivor: the 2K26 archive key is derived from the basename.'
          ],
          requires: ['byte-identical duplicate confirmed']
        });
    }
    if (sourceFolder && intendedName) {
      return build('duplicate-name',
        `Another mod already uses the name ${file ? `"${file}"` : 'this archive name'}, and this archive is different. Two different payloads cannot share one CAK name.`,
        'In 2K26 the archive key is derived from the basename and the payload keys are derived from that key, so a distinct archive cannot simply be renamed after baking; it has to be rebuilt under a name that is not in use.',
        rebakeFix(intendedName, 'rebuild under a unique, unused basename'));
    }
    return build('duplicate-name',
      `Another mod already uses the name ${file ? `"${file}"` : 'this archive name'}. Two different archives cannot share one CAK name.`,
      'No authoring folder or intended basename was supplied, so no unique name can be chosen for the rebuild; and renaming the existing file is not safe because the 2K26 archive key is derived from the basename.');
  }

  if (hint === 'table-conflict') {
    return build('table-conflict',
      `This archive is structurally acceptable, but ${otherMod ? `${otherMod} ` : 'another mod '}already overrides the same registration table${table ? ` (${table})` : ''}. Only one of them can take effect.`,
      'Report-only. The winning row is decided by manifest order, and reordering or removing the owner\'s mods is an owner decision, not a defect in this archive. Nothing about the file itself is broken, so no repair is proposed.');
  }

  // 2. Magic and catalogue version are the strongest physical evidence: the
  //    2K26 loader accepts exactly "FDIR" + 09 09 00 81 and nothing else.
  if (magic && magic.toUpperCase() !== 'FDIR') {
    const known = FOREIGN_MAGICS[magic] || '';
    return build('not-a-cak',
      `This file is not a CAK archive. It starts with "${magic}"${known ? ` (${known})` : ''}, while WWE 2K26 archives start with the FDIR 9.9 header.`,
      `cak_validator.cpp compares the first 8 bytes against FDIR 09 09 00 81 and rejects anything else as "unexpected CAK magic/version". No Aurora Forge tool turns another container into a loadable CAK without the unpacked payload files.`);
  }

  const versionKnown = Number.isInteger(head.major) && Number.isInteger(head.minor);
  const looksTarget = Boolean(magic) && magic.toUpperCase() === 'FDIR' && versionKnown
    && head.major === TARGET_MAJOR && head.minor === TARGET_MINOR;
  if ((magic && magic.toUpperCase() === 'FDIR') && versionKnown) {
    const isTarget = head.major === TARGET_MAJOR && head.minor === TARGET_MINOR;
    const isNewer = head.major > TARGET_MAJOR || (head.major === TARGET_MAJOR && head.minor > TARGET_MINOR);
    if (!isTarget && isNewer) {
      return build('newer-generation',
        `This archive uses FDIR ${head.major}.${head.minor}, newer than the FDIR 9.9 (WWE 2K26) catalog Aurora Forge writes.`,
        `archive-repackager.js emits FDIR 9.9 only and cak-reader.js parses that layout; there is no reader for FDIR ${head.major}.${head.minor}, so a conversion would have to be invented rather than performed.`);
    }
    if (!isTarget) {
      return build('older-generation',
        `This is ${generationLabel(head.major, head.minor)}, not a WWE 2K26 archive. The loader only accepts FDIR 9.9, so it rejects the file before reading any records.`,
        `The version bytes are ${head.major}.${head.minor} instead of 9.9, which is exactly what cak_validator.cpp checks. cak-foundry already reads these older containers (cak20-reader.js for the 2K19/2K20 form, cak-v93-backend.js for FDIR 8.3 and 9.3) and archive-repackager.buildCak writes 9.9, so a re-wrap is an existing capability.`,
        rewrapFix());
    }
  }

  // 3. Physical size problems.
  if (size !== null && size < 92) {
    return build('truncated',
      `This file is only ${formatBytes(size)}; a CAK needs at least a 92-byte header before any catalog can be read, so the file is incomplete or is not the archive that was intended.`,
      `cak_validator.cpp rejects anything under 92 bytes as "invalid archive size" and cak-reader.js needs the same 92-byte prefix. Missing bytes cannot be reconstructed from what remains, and no repository tool re-downloads or extends an archive.`);
  }

  if (head.words) {
    const [fileCount, folderCount] = head.words;
    const catalogEnd = Number(head.words[17]) + Number(head.words[15]);
    if (fileCount > MAX_FILES || folderCount > MAX_FOLDERS) {
      return build('oversized',
        `This archive declares ${fileCount} files and ${folderCount} folders, beyond the ${MAX_FILES} files / ${MAX_FOLDERS} folders the 2K26 loader will parse.`,
        'These caps come from the header sanity check in cak_validator.cpp; a catalogue that large is refused before it is used. No tool in the repository splits or trims an existing catalogue.');
    }
    if (size !== null && Number.isFinite(catalogEnd) && catalogEnd > size) {
      return build('truncated',
        `This CAK is incomplete: its catalog claims to end at byte ${catalogEnd}, but the file is only ${formatBytes(size)}.`,
        'The catalogue offsets run past the end of the file, which is what "the archive ended before the requested catalog data was read" reports. The missing tail cannot be rebuilt from the surviving bytes.');
    }
  }

  if (size !== null && size > MAX_ARCHIVE_BYTES) {
    return build('oversized',
      `This archive is ${formatBytes(size)}, over the 8 GiB the 2K26 loader accepts for one CAK file.`,
      'cak_validator.cpp rejects any archive larger than 8 GiB outright. No repository tool splits an existing archive into several, so the fix has to happen in the source bake rather than in the import step.');
  }

  // 4. Textual evidence for failures that the supplied bytes cannot prove.
  if (hint === 'catalog-names') {
    if (sourceFolder) {
      return build('catalog-names',
        'The CAK catalog is damaged: its name/path table or record offsets cannot be decoded, so Aurora Forge cannot tell which files the archive contains.',
        'The rejection came from the catalogue checks (decodeStringTable / parseFiles / parseHashes in cak-reader.js). The payload bytes may still be intact, and buildCak rebuilds a complete catalogue from real folder paths, so the supplied authoring folder is the repair path.',
        rebakeFix(intendedName, 'rebuild the damaged catalog from the authoring folder'));
    }
    return build('catalog-names',
      'The CAK catalog is damaged: its name/path table or record offsets cannot be decoded, so Aurora Forge cannot tell which files the archive contains.',
      'Rebuilding the catalog needs the real Root paths, because the repackager hashes folder and file names into the catalogue (lowercased FNV-1a64). No authoring folder was supplied, so the correct paths would have to be guessed, and a guessed path produces an archive that never loads.');
  }

  if (hint === 'wrong-key') {
    if (sourceFolder && intendedName) {
      return build('wrong-key',
        'The archive could not be unlocked: its catalog does not decode under the key this filename derives.',
        'For 2K26 the archive key is derived from the basename and each payload key is derived from that same key (deriveArchiveKeyV99 + derivePayloadKey in archive-repackager.js), so the repair is a rebuild under the intended name, not a key edit.',
        rebakeFix(intendedName, 'regenerate the catalog and payload keys under the intended basename'));
    }
    return build('wrong-key',
      'The archive could not be unlocked: its catalog does not decode under the key derived from this filename. A CAK that was renamed after baking usually looks like this.',
      'The 2K26 archive key comes from the basename and the payload keys are derived from it, so renaming an already-baked CAK cannot be undone by renaming it back alone, and no authoring folder was supplied to rebuild the keys.');
  }

  if (hint === 'truncated') {
    return build('truncated',
      'This CAK is incomplete: the data it claims to contain is not all present, so the catalog or payload read stopped early.',
      'Missing bytes cannot be reconstructed from the surviving data, and no repository tool re-downloads or extends an archive. The usable repair is to re-obtain or re-bake the file from its source.');
  }

  if (hint === 'oversized') {
    return build('oversized',
      'This archive exceeds what the 2K26 loader accepts for a single CAK (8 GiB, at most 2,000,000 files and 1,000,000 folders).',
      'The limits are enforced in cak_validator.cpp and there is no split or trim operation in the repository, so the reduction has to be made at the source bake rather than during import.');
  }

  if (hint === 'not-a-cak' && !looksTarget) {
    return build('not-a-cak',
      `This file is not a recognizable CAK archive${errorText ? `: ${errorText}` : '.'}`,
      'Neither the FDIR magic nor a supported catalogue version could be established, and no payload folder was supplied, so nothing in the repository can rebuild this file into a CAK.');
  }

  // A generation complaint without the version bytes is not proof of direction:
  // the scanner may be reporting the 2K26 loader's magic mismatch, which says
  // nothing about whether the file is older or newer.
  if (hint === 'older-generation' || hint === 'newer-generation') {
    return build(hint,
      `This archive was rejected as a different CAK generation than WWE 2K26 (FDIR 9.9): ${errorText || 'no version detail was supplied'}.`,
      'The rejection names a generation but carries no catalog version bytes, so which direction (older and re-wrappable, or newer and unreadable) is unknown. Supplying the first 8 header bytes lets this module choose a real repair; without them any fix would be a guess.');
  }

  if (looksTarget) {
    return build('unknown-rejection',
      `This file already carries a WWE 2K26 (FDIR 9.9) header, so the reported reason${errorText ? ` "${errorText}"` : ''} does not match what the bytes show. The rejection is real, but its stated cause is not.`,
      'cak_validator.cpp rejects a 9.9 archive only on catalogue structure, size or key checks, never on magic. Because the supplied evidence contradicts the reason, attributing a cause here would be a guess; a specific validator message (or the 21-word catalogue header) would identify the real failure.');
  }

  return build('unknown-rejection',
    `The archive was rejected${file ? ` (${file})` : ''}, but the reported reason${errorText ? ` "${errorText}"` : ''} does not match a known CAK failure.`,
    'No evidence in the rejection identifies a specific cause, and this module only proposes repairs that an existing Aurora Forge tool actually performs, so guessing a fix could hide a real defect.');
}

if (require.main === module) {
  try {
    const raw = process.argv[2];
    if (!raw) throw new Error('Usage: node cak-import-fixes.js \'{"file":"x.cak","error":"...","bytes":123}\'');
    console.log(JSON.stringify(classify(JSON.parse(raw)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { classify, CODES, MAX_ARCHIVE_BYTES, MAX_FILES, MAX_FOLDERS };
