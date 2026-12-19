'use strict';

// Builds the CakeView bake invocation used by the TRIBUTE 26 Remastered host.
//
// Contract source: addons/tribute-remastered-v2-0-0/SPEC.md section 3.4
// (W21, 2026-11-10). The host's CakeviewHost.TryBuildStartInfo measures:
//   FileName         = CakeviewPath
//   Arguments        = "<root>\<folder with />" "<name>" 3 0x99
//   WorkingDirectory = <root>
//   UseShellExecute  = false
// The trailing 3 and 0x99 are literal arguments; their meaning to CakeView is
// not decoded by the specification, so this module reproduces them verbatim.
//
// This module never executes anything. It only builds and validates a plan.

const fs = require('node:fs');
const path = require('node:path');

const BAKE_MODE = '3';
const BAKE_MARKER = '0x99';

function isDirectory(absPath) {
  try {
    return fs.statSync(absPath).isDirectory();
  } catch {
    return false;
  }
}

function isFile(absPath) {
  try {
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
}

// Builds the invocation plan. Options: { root, exe, folder, name, checkPaths }.
// checkPaths defaults to true: the host only rejects blank values, but an
// Aurora-side plan must not point at a missing root, CakeView executable or
// bake folder. Pass checkPaths:false to mirror the host's blank-only rule.
function buildBakeInvocation(options = {}) {
  const root = typeof options.root === 'string' ? options.root : '';
  const exe = typeof options.exe === 'string' ? options.exe : '';
  const folder = typeof options.folder === 'string' ? options.folder : '';
  const name = typeof options.name === 'string' ? options.name : '';
  const checkPaths = options.checkPaths !== false;

  const errors = [];
  const warnings = [];
  if (root.trim() === '') errors.push('root is required.');
  if (exe.trim() === '') errors.push('exe (CakeviewPath) is required.');
  if (folder.trim() === '') errors.push('folder is required.');
  if (name.trim() === '') errors.push('name is required.');
  if (errors.length > 0) {
    return {
      ok: false,
      fileName: exe,
      arguments: '',
      workingDirectory: root,
      useShellExecute: false,
      argv: [],
      errors,
      warnings,
    };
  }
  if (/["\r\n]/.test(name)) {
    errors.push('name must not contain quotes or line breaks.');
  }

  const rootFull = path.win32.resolve(root);
  // The host does Path.Combine(tributeRoot, folder).Replace('\\','/'); a rooted
  // folder therefore replaces the root. Mirror that, then warn when it escapes.
  const folderFull = path.win32.resolve(rootFull, folder);
  const folderArg = folderFull.split(/[\\/]/).join('/');
  const exeFull = path.win32.isAbsolute(exe)
    ? path.win32.normalize(exe)
    : path.win32.resolve(rootFull, exe);

  if (checkPaths) {
    if (!isDirectory(rootFull)) errors.push(`root directory not found: ${rootFull}`);
    if (!isFile(exeFull)) errors.push(`CakeView executable not found: ${exeFull}`);
    if (!isDirectory(folderFull)) errors.push(`bake folder not found: ${folderFull}`);
  }
  const rootPrefix = rootFull.replace(/[\\/]+$/, '') + path.win32.sep;
  if (!folderFull.toLowerCase().startsWith(rootPrefix.toLowerCase())) {
    warnings.push(`bake folder is outside the install root: ${folderFull}`);
  }

  // Exact host argument string: "<folder>" "<name>" 3 0x99
  const argumentString = `"${folderArg}" "${name}" ${BAKE_MODE} ${BAKE_MARKER}`;
  // argv form for spawn without a shell: no literal quotes are needed.
  const argv = [folderArg, name, BAKE_MODE, BAKE_MARKER];

  return {
    ok: errors.length === 0,
    fileName: exe,
    resolvedExe: exeFull,
    arguments: argumentString,
    workingDirectory: rootFull,
    useShellExecute: false,
    argv,
    folder: folderArg,
    name,
    errors,
    warnings,
  };
}

module.exports = {
  BAKE_MODE,
  BAKE_MARKER,
  buildBakeInvocation,
};
