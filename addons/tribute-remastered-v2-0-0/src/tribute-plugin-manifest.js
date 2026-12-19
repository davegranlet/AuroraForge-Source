'use strict';

// Reader/validator for the TRIBUTE 26 Remastered plugin manifest contract.
//
// Contract source: addons/tribute-remastered-v2-0-0/SPEC.md section 2
// (W21, 2026-11-10). The rules below are the measured host behaviour: the
// manifest fields and validation order, the path-containment rule, the silent
// skip for enabled:false, and the exact problem strings the host records.
//
// This module never writes and never loads an assembly. The entry check reads
// PE/CLI metadata bytes only; it does not execute anything.
//
// Problem strings are contract literals quoted from the specification as
// evidence, not copied code.

const fs = require('node:fs');
const path = require('node:path');

const MANIFEST_NAME = 'plugin.json';
const SUPPORTED_API = 1;

// ---------------------------------------------------------------------------
// Lenient JSON reader (System.Text.Json options used by the host:
// PropertyNameCaseInsensitive, ReadCommentHandling.Skip, AllowTrailingCommas)
// ---------------------------------------------------------------------------

function stripJsonNoise(text) {
  let out = '';
  let i = 0;
  const n = text.length;
  let inString = false;
  while (i < n) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') inString = false;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function stripTrailingCommas(text) {
  let out = '';
  let i = 0;
  const n = text.length;
  let inString = false;
  while (i < n) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') inString = false;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < n && /\s/.test(text[j])) j += 1;
      if (text[j] === '}' || text[j] === ']') {
        i += 1;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

function parseJsonLenient(text) {
  const stripped = stripTrailingCommas(stripJsonNoise(String(text).replace(/^\uFEFF/, '')));
  try {
    return { ok: true, value: JSON.parse(stripped) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// Reads the raw JSON token for each known manifest key, outside strings, so
// the validator can apply the host's type rules (api must be an integer
// literal, enabled must be true/false/null, the rest must be strings).
function scanManifestTokens(text) {
  const tokens = new Map();
  const src = stripJsonNoise(String(text).replace(/^\uFEFF/, ''));
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === '"') {
      let j = i + 1;
      let key = '';
      let escaped = false;
      while (j < n) {
        const c = src[j];
        if (escaped) {
          key += c;
          escaped = false;
          j += 1;
          continue;
        }
        if (c === '\\') {
          escaped = true;
          j += 1;
          continue;
        }
        if (c === '"') break;
        key += c;
        j += 1;
      }
      let k = j + 1;
      while (k < n && /\s/.test(src[k])) k += 1;
      if (src[k] === ':') {
        k += 1;
        while (k < n && /\s/.test(src[k])) k += 1;
        let token;
        if (src[k] === '"') {
          let m = k + 1;
          let esc = false;
          while (m < n) {
            const c = src[m];
            if (esc) {
              esc = false;
              m += 1;
              continue;
            }
            if (c === '\\') {
              esc = true;
              m += 1;
              continue;
            }
            if (c === '"') break;
            m += 1;
          }
          token = src.slice(k, m + 1);
          i = m + 1;
        } else {
          let m = k;
          while (m < n && !',}]'.includes(src[m]) && !/\s/.test(src[m])) m += 1;
          token = src.slice(k, m);
          i = m;
        }
        tokens.set(key.toLowerCase(), token);
      } else {
        i = j + 1;
      }
      continue;
    }
    i += 1;
  }
  return tokens;
}

function tokenString(token) {
  if (token === undefined || token === null) return null;
  if (!token.startsWith('"')) return undefined;
  try {
    const value = JSON.parse(token);
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

function tokenBooleanOrNull(token) {
  if (token === undefined || token === null || token === 'null') return { ok: true, value: null };
  if (token === 'true') return { ok: true, value: true };
  if (token === 'false') return { ok: true, value: false };
  return { ok: false };
}

function tokenInteger(token) {
  if (token === undefined || token === null) return { ok: true, value: 0, present: false };
  if (!/^-?\d+$/.test(token)) return { ok: false };
  const value = Number.parseInt(token, 10);
  if (!Number.isSafeInteger(value)) return { ok: false };
  return { ok: true, value, present: true };
}

// ---------------------------------------------------------------------------
// Minimal PE/CLI metadata probe (read-only, no execution)
// ---------------------------------------------------------------------------

function heapHasString(heap, wanted) {
  const needle = Buffer.from(wanted, 'utf8');
  let i = 1; // heap offset 0 is the empty string
  while (i < heap.length) {
    let end = i;
    while (end < heap.length && heap[end] !== 0) end += 1;
    if (end - i === needle.length && heap.compare(needle, 0, needle.length, i, end) === 0) {
      return true;
    }
    i = end + 1;
  }
  return false;
}

function entryNameCandidates(entryName) {
  const candidates = new Set();
  candidates.add(entryName);
  const last = entryName.split(/[.+/\\]/).filter(Boolean).pop();
  if (last) {
    candidates.add(last);
    const arity = last.indexOf('`');
    if (arity > 0) candidates.add(last.slice(0, arity));
  }
  return candidates;
}

// Reads the #Strings heap of a .NET assembly and reports whether the entry type
// name can be found. The metadata heap stores namespaces and simple type names
// as separate null-terminated strings, so a fully qualified name is not
// necessarily present as one string; the simple name is the necessary
// condition. This is a cheap heuristic, not a type load: a hit proves nothing
// about ITributePlugin assignment, and a miss is only reported when neither
// the full name nor the simple name exists in the heap.
function probeDotNetAssembly(filePath, entryName) {
  const result = {
    file: filePath,
    isPe: false,
    isManaged: false,
    entryPresent: null,
    referencesDevKit: null,
    error: null,
  };
  let buf;
  try {
    buf = fs.readFileSync(filePath);
  } catch (err) {
    result.error = err.message;
    return result;
  }
  if (buf.length < 0x40 || buf.toString('latin1', 0, 2) !== 'MZ') {
    result.error = 'not a PE image (missing MZ)';
    return result;
  }
  const peOff = buf.readUInt32LE(0x3C);
  if (peOff + 24 > buf.length || buf.toString('latin1', peOff, peOff + 4) !== 'PE\0\0') {
    result.error = 'not a PE image (missing PE signature)';
    return result;
  }
  result.isPe = true;
  const coff = peOff + 4;
  const sectionCount = buf.readUInt16LE(coff + 2);
  const optionalSize = buf.readUInt16LE(coff + 16);
  const optional = coff + 20;
  if (optional + optionalSize > buf.length) {
    result.error = 'truncated optional header';
    return result;
  }
  const magic = buf.readUInt16LE(optional);
  if (magic !== 0x10B && magic !== 0x20B) {
    result.error = `unknown optional header magic 0x${magic.toString(16)}`;
    return result;
  }
  const dataDirectoryBase = optional + (magic === 0x20B ? 112 : 96);
  const clrRva = buf.readUInt32LE(dataDirectoryBase + 14 * 8);
  const clrSize = buf.readUInt32LE(dataDirectoryBase + 14 * 8 + 4);
  if (clrRva === 0 || clrSize === 0) {
    result.error = 'no CLR header (not a .NET assembly)';
    return result;
  }
  result.isManaged = true;
  const sectionBase = optional + optionalSize;
  const rvaToOffset = (rva) => {
    for (let i = 0; i < sectionCount; i += 1) {
      const s = sectionBase + i * 40;
      if (s + 40 > buf.length) break;
      const virtualSize = buf.readUInt32LE(s + 8);
      const virtualAddress = buf.readUInt32LE(s + 12);
      const rawSize = buf.readUInt32LE(s + 16);
      const rawPointer = buf.readUInt32LE(s + 20);
      if (rva >= virtualAddress && rva < virtualAddress + Math.max(virtualSize, rawSize)) {
        return rawPointer + (rva - virtualAddress);
      }
    }
    return -1;
  };
  const cliOffset = rvaToOffset(clrRva);
  if (cliOffset < 0 || cliOffset + 16 > buf.length) {
    result.error = 'CLR header RVA outside any section';
    return result;
  }
  const metadataRva = buf.readUInt32LE(cliOffset + 8);
  const metadataOffset = rvaToOffset(metadataRva);
  if (metadataOffset < 0 || metadataOffset + 16 > buf.length) {
    result.error = 'metadata root RVA outside any section';
    return result;
  }
  if (buf.toString('latin1', metadataOffset, metadataOffset + 4) !== 'BSJB') {
    result.error = 'metadata root signature missing';
    return result;
  }
  const versionLength = buf.readUInt32LE(metadataOffset + 12);
  let p = metadataOffset + 16 + versionLength + 2; // version string, then Flags
  if (p + 2 > buf.length) {
    result.error = 'metadata stream count missing';
    return result;
  }
  const streamCount = buf.readUInt16LE(p);
  p += 2;
  let stringsOffset = -1;
  let stringsSize = 0;
  for (let i = 0; i < streamCount; i += 1) {
    if (p + 8 > buf.length) break;
    const offset = buf.readUInt32LE(p);
    const size = buf.readUInt32LE(p + 4);
    p += 8;
    let nameEnd = p;
    while (nameEnd < buf.length && buf[nameEnd] !== 0) nameEnd += 1;
    const name = buf.toString('latin1', p, nameEnd);
    p = (nameEnd + 1 + 3) & ~3;
    if (name === '#Strings') {
      stringsOffset = metadataOffset + offset;
      stringsSize = size;
    }
  }
  if (stringsOffset < 0) {
    result.error = '#Strings heap not found';
    return result;
  }
  const heap = buf.subarray(stringsOffset, stringsOffset + stringsSize);
  let present = false;
  for (const candidate of entryNameCandidates(entryName)) {
    if (heapHasString(heap, candidate)) {
      present = true;
      break;
    }
  }
  result.entryPresent = present;
  result.referencesDevKit = heapHasString(heap, 'ITributePlugin');
  return result;
}

// ---------------------------------------------------------------------------
// Manifest validation (SPEC 2.2, 2.6)
// ---------------------------------------------------------------------------

function isFile(absPath) {
  try {
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(absPath) {
  try {
    return fs.statSync(absPath).isDirectory();
  } catch {
    return false;
  }
}

// Mirrors PluginCatalog.TryResolveInside: reject rooted paths, resolve the
// candidate against the plugin folder, and require the result to stay under
// the plugin folder (OrdinalIgnoreCase prefix check).
function resolveInside(pluginDir, relativeAssembly) {
  const fullPluginDir = path.resolve(pluginDir);
  if (path.win32.isAbsolute(relativeAssembly) || /^[\\/]{2}/.test(relativeAssembly)) {
    return null;
  }
  const candidate = path.win32.resolve(fullPluginDir, relativeAssembly);
  const prefix = fullPluginDir.replace(/[\\/]+$/, '') + path.sep;
  if (!candidate.toLowerCase().startsWith(prefix.toLowerCase())) return null;
  return candidate;
}

function defaultHostAssemblyPaths(folder) {
  // <root>/Plugins/<folder> -> <root>; the host's own binaries live in
  // <root>/TCore (SPEC 2.7 correction 1).
  const root = path.dirname(path.dirname(path.resolve(folder)));
  const tcore = path.join(root, 'TCore');
  const paths = [];
  try {
    for (const entry of fs.readdirSync(tcore, { withFileTypes: true })) {
      if (entry.isFile() && /\.(dll|exe)$/i.test(entry.name)) {
        paths.push(path.join(tcore, entry.name));
      }
    }
  } catch {
    // No TCore directory: no host assemblies to compare against.
  }
  return paths;
}

function samePath(a, b) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

// Validates one plugin folder. Returns a structured result; never throws.
function validatePluginFolder(folderInput, options = {}) {
  const folder = path.resolve(folderInput);
  const folderName = path.basename(folder);
  const result = {
    folder,
    folderName,
    manifestPath: path.join(folder, MANIFEST_NAME),
    status: 'invalid',
    problem: null,
    problems: [],
    manifest: null,
    resolvedAssembly: null,
    hostAssembly: false,
    entryCheck: 'skipped',
    referencesDevKit: null,
    warnings: [],
  };

  let raw;
  try {
    raw = fs.readFileSync(result.manifestPath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      result.status = 'missing-manifest';
      result.problem = `${folderName} has no plugin.json.`;
    } else {
      result.status = 'unreadable';
      result.problem = `${folderName}: plugin.json could not be read. ${err.message}`;
    }
    result.problems.push(result.problem);
    return result;
  }

  const parsed = parseJsonLenient(raw);
  if (!parsed.ok) {
    result.status = 'unreadable';
    result.problem = `${folderName}: plugin.json could not be read. ${parsed.error}`;
    result.problems.push(result.problem);
    return result;
  }
  if (parsed.value === null || parsed.value === undefined) {
    result.status = 'empty';
    result.problem = `${folderName}: plugin.json is empty.`;
    result.problems.push(result.problem);
    return result;
  }
  if (typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
    result.status = 'unreadable';
    result.problem = `${folderName}: plugin.json could not be read. the root value must be an object.`;
    result.problems.push(result.problem);
    return result;
  }

  const tokens = scanManifestTokens(raw);
  const apiToken = tokenInteger(tokens.get('api'));
  if (!apiToken.ok) {
    result.status = 'unreadable';
    result.problem = `${folderName}: plugin.json could not be read. api must be an integer.`;
    result.problems.push(result.problem);
    return result;
  }
  const enabledToken = tokenBooleanOrNull(tokens.get('enabled'));
  if (!enabledToken.ok) {
    result.status = 'unreadable';
    result.problem = `${folderName}: plugin.json could not be read. enabled must be true or false.`;
    result.problems.push(result.problem);
    return result;
  }
  const stringFields = {};
  for (const key of ['id', 'name', 'version', 'assembly', 'entry']) {
    const token = tokens.get(key);
    const value = tokenString(token);
    if (value === undefined) {
      result.status = 'unreadable';
      result.problem = `${folderName}: plugin.json could not be read. ${key} must be a string.`;
      result.problems.push(result.problem);
      return result;
    }
    stringFields[key] = value;
  }

  const enabled = enabledToken.value !== false;
  const api = apiToken.value;
  const name = (stringFields.name || '').trim() || folderName;
  const version = (stringFields.version || '').trim();
  result.manifest = {
    id: stringFields.id,
    name: stringFields.name,
    version: stringFields.version,
    api,
    assembly: stringFields.assembly,
    entry: stringFields.entry,
    enabled: enabledToken.value,
  };

  // Validation order measured in SPEC 2.2: enabled:false skips silently, then
  // api, then assembly/entry presence, then containment, then existence.
  if (!enabled) {
    result.status = 'skipped';
    return result;
  }
  if (api !== SUPPORTED_API) {
    result.problem = `${name}: Dev Kit API ${api} is not supported. This Tribute speaks API ${SUPPORTED_API}.`;
    result.problems.push(result.problem);
    return result;
  }
  if (stringFields.assembly.trim() === '' || stringFields.entry.trim() === '') {
    result.problem = `${name}: plugin.json needs assembly and entry.`;
    result.problems.push(result.problem);
    return result;
  }

  const assemblyPath = resolveInside(folder, stringFields.assembly);
  if (!assemblyPath) {
    result.problem = `${name}: assembly must be a file inside the plugin folder.`;
    result.problems.push(result.problem);
    return result;
  }
  result.resolvedAssembly = assemblyPath;

  // An explicit array (even empty) disables the default discovery.
  const hostPaths = Array.isArray(options.hostAssemblyPaths)
    ? options.hostAssemblyPaths
    : defaultHostAssemblyPaths(folder);
  if (hostPaths.some((p) => samePath(p, assemblyPath))) {
    result.hostAssembly = true;
    result.problem = `${name}: assembly must be a file inside the plugin folder.`;
    result.problems.push(result.problem);
    return result;
  }

  if (!isFile(assemblyPath)) {
    result.problem = `${name}: ${path.basename(assemblyPath)} was not found.`;
    result.problems.push(result.problem);
    return result;
  }

  if (options.checkEntry === false) {
    result.entryCheck = 'skipped';
    result.status = 'valid';
    return result;
  }

  const entryName = stringFields.entry.trim();
  const probe = probeDotNetAssembly(assemblyPath, entryName);
  if (probe.error) {
    if (probe.isPe && !probe.isManaged) {
      result.problem = `${name}: ${path.basename(assemblyPath)} is not a .NET assembly.`;
    } else {
      result.problem = `${name}: ${path.basename(assemblyPath)} could not be read as a .NET assembly. ${probe.error}`;
    }
    result.problems.push(result.problem);
    return result;
  }
  result.entryCheck = probe.entryPresent ? 'present' : 'absent';
  result.referencesDevKit = probe.referencesDevKit;
  if (!probe.entryPresent) {
    result.problem = `${name}: entry ${entryName} is not an ITributePlugin.`;
    result.problems.push(result.problem);
    return result;
  }
  if (!probe.referencesDevKit) {
    result.warnings.push(
      `${name}: the assembly metadata has no ITributePlugin string; it cannot implement Tribute.DevKit.ITributePlugin.`,
    );
  }
  result.status = 'valid';
  return result;
}

// Validates <root>/Plugins. A missing folder is an empty catalog with no
// problems (SPEC 2.1). Folders are processed in OrdinalIgnoreCase name order.
function validatePluginCatalog(pluginsRootInput, options = {}) {
  const pluginsRoot = path.resolve(pluginsRootInput);
  const result = {
    root: pluginsRoot,
    present: isDirectory(pluginsRoot),
    folders: [],
    problems: [],
    valid: 0,
    skipped: 0,
    invalid: 0,
  };
  if (!result.present) return result;
  let names;
  try {
    names = fs.readdirSync(pluginsRoot).sort((a, b) => {
      const la = a.toLowerCase();
      const lb = b.toLowerCase();
      return la < lb ? -1 : la > lb ? 1 : 0;
    });
  } catch (err) {
    result.problems.push(`Plugins folder could not be read. ${err.message}`);
    return result;
  }
  for (const name of names) {
    const full = path.join(pluginsRoot, name);
    if (!isDirectory(full)) continue;
    const folder = validatePluginFolder(full, options);
    result.folders.push(folder);
    if (folder.status === 'valid') result.valid += 1;
    else if (folder.status === 'skipped') result.skipped += 1;
    else {
      result.invalid += 1;
      result.problems.push(...folder.problems);
    }
  }
  return result;
}

module.exports = {
  MANIFEST_NAME,
  SUPPORTED_API,
  parseJsonLenient,
  scanManifestTokens,
  probeDotNetAssembly,
  resolveInside,
  validatePluginFolder,
  validatePluginCatalog,
};
