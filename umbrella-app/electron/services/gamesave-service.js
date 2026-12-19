'use strict';

// WGE/TCAW-shaped encrypted container service.
//
// The container is a TCAW header with AES-256-GCM and an Oodle-compressed CINT
// payload (see animation/tools/aurora-formats/gamesave.js). This service adds
// the two things the pure codec deliberately does not own:
//
//   * the 32-byte key, supplied by the user and stored in the app's user data
//     directory (never in the repository, never bundled);
//   * Oodle compression/decompression through the existing AuroraCakHelper.
//
// Save editing is Save-As-only: it refuses to overwrite the input or an
// existing destination and reopens/verifies the complete output before write.
//
// SCOPE (evidence, 2026-11-08): this codec reads/writes TCAW *pack* containers
// only. The real WWE 2K26 Steam Cloud save set
// (<Steam>\userdata\<account>\3717070\remote\: contents_file_a.bin,
// contents_file_b.bin and 33 named chunks) is a different, still-closed format -
// none of those files contains a TCAW, CINT, ZLIB or SOBS marker, and the one
// 32-byte AES key embedded in WGE_SaveData.dll does not authenticate any of them
// under 1,132 GCM layout/AAD combinations. This module therefore has no
// Steam Cloud save support; see inventory/gamesave-wge/REPORT.md.

const crypto = require('crypto');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_KEY_FILE = 4096;

function createGameSaveService(options = {}) {
  // The source checkout keeps this codec under animation/tools. Packaged apps
  // inject the copy staged under app/tools/entry-studio so this never resolves
  // to a repository-only path beside resources/app.asar.
  const gamesaveModulePath = options.gamesaveModulePath
    || path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'aurora-formats', 'gamesave');
  const gamesave = require(gamesaveModulePath);
  const userDataPath = options.userDataPath || '';
  const helperPath = options.helperPath || (() => '');
  const oodlePath = options.oodlePath || (() => '');
  const compressor = typeof options.compress === 'function' ? options.compress : compress;
  const keyFile = userDataPath ? path.join(userDataPath, 'wge-save-key.txt') : '';

  function normalizeKey(value) {
    const text = String(value || '').trim().replace(/^0x/i, '').replace(/[\s:_-]/g, '');
    if (!/^[0-9a-fA-F]{64}$/.test(text)) throw new Error('The save key must be 64 hexadecimal characters (32 bytes).');
    return Buffer.from(text, 'hex');
  }

  function keyStatus() {
    if (!keyFile || !fs.existsSync(keyFile)) return { present: false };
    const stat = fs.statSync(keyFile);
    return { present: stat.size > 0 && stat.size <= MAX_KEY_FILE, source: 'user data' };
  }

  function storeKey(value) {
    if (!keyFile) throw new Error('user data directory is unavailable');
    const key = normalizeKey(value);
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, key.toString('hex') + '\n', { mode: 0o600 });
    return { ok: true, bytes: key.length };
  }

  function clearKey() {
    if (keyFile && fs.existsSync(keyFile)) fs.rmSync(keyFile, { force: true });
    return { ok: true };
  }

  function loadKey() {
    if (!keyFile || !fs.existsSync(keyFile)) throw new Error('No save key is stored yet. Add your own 32-byte key first.');
    return normalizeKey(fs.readFileSync(keyFile, 'utf8'));
  }

  function helper() {
    const resolved = helperPath();
    if (!resolved || !fs.existsSync(resolved)) throw new Error('The Aurora CAK helper is missing, so Oodle decompression is unavailable.');
    return resolved;
  }

  function oodle() {
    const resolved = oodlePath();
    if (!resolved || !fs.existsSync(resolved)) throw new Error('oo2core_9_win64.dll was not found; choose the game folder in Setup first.');
    return resolved;
  }

  function decompress(payload, expectedBytes) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-save-'));
    try {
      const input = path.join(directory, 'payload.bin');
      const output = path.join(directory, 'inner.bin');
      const request = path.join(directory, 'request.json');
      fs.writeFileSync(input, payload);
      fs.writeFileSync(request, JSON.stringify({
        action: 'decompress',
        inputPath: input,
        outputPath: output,
        oodlePath: oodle(),
        outputBytes: expectedBytes,
      }));
      const run = cp.spawnSync(helper(), [request], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      if (run.error) throw new Error(`Oodle helper could not start: ${run.error.message}`);
      if (run.status !== 0) throw new Error(`Oodle helper failed: ${String(run.stderr || run.stdout || '').trim() || `exit ${run.status}`}`);
      const report = JSON.parse(String(run.stdout || '').trim());
      if (!report.Ok) throw new Error('Oodle helper reported failure.');
      return fs.readFileSync(output);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }

  function compress(payload) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-save-compress-'));
    try {
      const input = path.join(directory, 'inner.bin');
      const output = path.join(directory, 'payload.bin');
      const request = path.join(directory, 'request.json');
      fs.writeFileSync(input, payload);
      fs.writeFileSync(request, JSON.stringify({
        action: 'compress',
        inputPath: input,
        outputPath: output,
        oodlePath: oodle(),
      }));
      const run = cp.spawnSync(helper(), [request], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      if (run.error) throw new Error(`Oodle helper could not start: ${run.error.message}`);
      if (run.status !== 0) throw new Error(`Oodle helper failed: ${String(run.stderr || run.stdout || '').trim() || `exit ${run.status}`}`);
      const report = JSON.parse(String(run.stdout || '').trim());
      if (!report.Ok || !report.RoundTripVerified) throw new Error('Oodle helper did not verify its compressed output.');
      if (!fs.existsSync(output)) throw new Error('Oodle helper reported success without creating compressed output.');
      return fs.readFileSync(output);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }

  function inspect(file) {
    const buffer = fs.readFileSync(path.resolve(String(file || '')));
    if (buffer.length === 0) throw new Error('The selected file is empty.');
    return gamesave.inspect(buffer);
  }

  const decompressor = typeof options.decompress === 'function' ? options.decompress : decompress;

  // Recovers the TCAW *pack* container key from a WGE_SaveData.dll.
  //
  // The key is not stored as a data blob: the compiler emitted it as eight
  // `mov dword ptr [rbp+disp8], imm32` stores writing 32 contiguous stack bytes.
  // We scan for such runs, then keep only a candidate that authenticates the
  // user's own TCAW pack. No key material exists in this repository.
  //
  // Limits proven on 2026-11-08 (see inventory/gamesave-wge/REPORT.md):
  //   * WGE_SaveData.dll is not shipped with WWE 2K26; it belongs to TRIBUTE 26,
  //     so this cannot be pointed at the game folder;
  //   * in that DLL the eight stores are interleaved with other instructions, so
  //     this contiguous-run scan returns ASCII charset-table false positives and
  //     never the real key;
  //   * the key it would recover is the TCAW pack key, which does not open the
  //     real Steam Cloud save chunks.
  function candidatesFromDll(buffer) {
    const candidates = [];
    const seen = new Set();
    let run = [];
    let step = 0;
    let expectedDisp = null;

    const flush = () => {
      if (run.length >= 32) {
        for (let offset = 0; offset + 32 <= run.length; offset += step) {
          const key = Buffer.from(run.slice(offset, offset + 32));
          const id = key.toString('hex');
          if (!seen.has(id)) {
            seen.add(id);
            candidates.push(key);
          }
        }
      }
      run = [];
      expectedDisp = null;
      step = 0;
    };

    for (let index = 0; index + 4 < buffer.length;) {
      const opcode = buffer[index];
      const modrm = buffer[index + 1];
      let disp;
      let payloadIndex;
      let length;
      let width;

      if (opcode === 0xC6) {
        // mov byte ptr [rsp+disp8], imm8
        if (modrm === 0x44 && buffer[index + 2] === 0x24) {
          disp = buffer[index + 3]; payloadIndex = index + 4; length = 5; width = 1;
        } else if (modrm === 0x45 || modrm === 0x40) {
          disp = buffer[index + 2]; payloadIndex = index + 3; length = 4; width = 1;
        } else {
          if (run.length) flush();
          index += 1;
          continue;
        }
      } else if (opcode === 0xC7) {
        // mov dword ptr [rbp+disp8], imm32 and friends
        if (modrm === 0x45) {
          disp = buffer[index + 2]; payloadIndex = index + 3; length = 7; width = 4;
        } else if (modrm === 0x44 && buffer[index + 2] === 0x24) {
          disp = buffer[index + 3]; payloadIndex = index + 4; length = 8; width = 4;
        } else if (modrm === 0x85 && buffer.length > index + 10) {
          disp = buffer.readInt32LE(index + 2); payloadIndex = index + 6; length = 10; width = 4;
        } else {
          if (run.length) flush();
          index += 1;
          continue;
        }
      } else {
        if (run.length) flush();
        index += 1;
        continue;
      }

      if (payloadIndex + width > buffer.length) break;
      if (expectedDisp !== null && (disp !== expectedDisp + width || (step && step !== width))) {
        flush();
      }
      step = width;
      if (width === 4) {
        for (let byte = 0; byte < 4; byte += 1) run.push(buffer[payloadIndex + byte]);
      } else {
        run.push(buffer[payloadIndex]);
      }
      expectedDisp = disp;
      index += length;
    }
    flush();
    return candidates;
  }

  function deriveKeyFromDll(dllPath, savePath) {
    const dll = fs.readFileSync(path.resolve(String(dllPath || '')));
    if (dll.length === 0) throw new Error('The selected DLL is empty.');
    const save = fs.readFileSync(path.resolve(String(savePath || '')));
    const header = gamesave.parseHeader(save);
    const candidates = candidatesFromDll(dll);
    if (candidates.length === 0) throw new Error('No key-shaped instruction run was found in that DLL.');

    for (const key of candidates) {
      try {
        gamesave.decrypt(save, key);
        storeKey(key.toString('hex'));
        return { ok: true, candidates: candidates.length, header: { slotId: header.slotId, displayName: header.displayName } };
      } catch {
        // Wrong candidate; try the next one.
      }
    }
    throw new Error(`Tried ${candidates.length} candidate keys from that DLL; none authenticated this save.`);
  }

  function open(file, options = {}) {
    const buffer = fs.readFileSync(path.resolve(String(file || '')));
    const key = options.key ? normalizeKey(options.key) : loadKey();
    const parsed = gamesave.parse(buffer, { key, decompress: (payload) => decompressor(payload, gamesave.parseHeader(buffer).uncompressedBytes) });
    return {
      ok: true,
      file: path.resolve(String(file || '')),
      ...parsed,
      members: parsed.members.map((member, index) => ({
        index,
        id: member.id,
        bytes: member.bytes,
        json: member.json,
        preview: member.json ? null : member.body.subarray(0, 32).toString('hex'),
      })),
    };
  }

  function saveCopy(inputFile, outputFile, edits = []) {
    const inputPath = path.resolve(String(inputFile || ''));
    const outputPath = path.resolve(String(outputFile || ''));
    if (!inputFile || !outputFile) throw new Error('Choose both an input save and a new output path.');
    const samePath = process.platform === 'win32'
      ? inputPath.toLowerCase() === outputPath.toLowerCase()
      : inputPath === outputPath;
    if (samePath) throw new Error('Save As must use a different path; the original save cannot be overwritten.');
    if (fs.existsSync(outputPath)) throw new Error('The output file already exists; choose a new Save As path.');
    if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isFile()) throw new Error('The input save file does not exist.');
    if (!Array.isArray(edits)) throw new Error('Member edits must be an array.');

    const key = loadKey();
    const source = fs.readFileSync(inputPath);
    const parsed = gamesave.parse(source, {
      key,
      decompress: (payload) => decompressor(payload, gamesave.parseHeader(source).uncompressedBytes),
    });
    if (new Set(parsed.members.map((member) => member.id)).size !== parsed.members.length) {
      throw new Error('This save contains duplicate member IDs; editing is refused to avoid ambiguous member rewrites.');
    }
    const editMap = new Map();
    for (const edit of edits) {
      if (!edit || !Number.isInteger(edit.index) || edit.index < 0 || edit.index >= parsed.members.length) {
        throw new Error('A member edit has an invalid member index.');
      }
      if (editMap.has(edit.index)) throw new Error(`Member ${edit.index} was edited more than once.`);
      if (parsed.members[edit.index].json === null) throw new Error(`Member ${edit.index} is not a readable JSON member; binary members are preserved unchanged.`);
      let json;
      try { json = typeof edit.json === 'string' ? JSON.parse(edit.json) : edit.json; }
      catch { throw new Error(`Member ${edit.index} contains invalid JSON.`); }
      if (json === undefined) throw new Error(`Member ${edit.index} has no JSON value.`);
      editMap.set(edit.index, Buffer.from(JSON.stringify(json), 'utf8'));
    }
    if (editMap.size === 0) throw new Error('Make at least one JSON member edit before saving a copy.');

    const members = parsed.members.map((member, index) => ({
      id: member.id,
      body: editMap.has(index) ? editMap.get(index) : member.body,
    }));
    const output = gamesave.encode({
      header: parsed.header,
      displayName: parsed.header.displayName,
      members,
    }, { key, compress: compressor });

    const verified = gamesave.parse(output, {
      key,
      decompress: (payload) => decompressor(payload, gamesave.parseHeader(output).uncompressedBytes),
    });
    if (verified.members.length !== members.length) throw new Error('Save copy verification failed: member count changed.');
    for (const expected of members) {
      const actual = verified.members.find((member) => member.id === expected.id);
      if (!actual || !actual.body.equals(expected.body)) throw new Error(`Save copy verification failed for member ${expected.id}.`);
    }

    const directory = path.dirname(outputPath);
    if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new Error('The output folder does not exist.');
    const temporary = path.join(directory, `.${path.basename(outputPath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(temporary, output, { flag: 'wx' });
      // Same-directory hard-link creation is atomic and refuses an existing
      // destination, so an intervening file is never silently overwritten.
      fs.linkSync(temporary, outputPath);
      fs.unlinkSync(temporary);
    } finally {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    }
    return {
      ok: true,
      outputPath,
      inputBytes: source.length,
      outputBytes: output.length,
      memberCount: members.length,
      editedMemberIds: parsed.members.filter((_member, index) => editMap.has(index)).map((member) => member.id),
      verified: true,
    };
  }

  return { keyStatus, storeKey, clearKey, loadKey, inspect, open, saveCopy, normalizeKey, deriveKeyFromDll, candidatesFromDll };
}

module.exports = { createGameSaveService };
