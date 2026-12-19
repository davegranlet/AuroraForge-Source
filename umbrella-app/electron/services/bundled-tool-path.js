'use strict';

// A packaged build does not ship the repository layout: tools live under
// app/tools/... inside app.asar. Requiring a repo-relative path therefore works in
// development and fails in the installed app, which is what produced
// "The import check is not available in this build yet."
// These candidates list the packaged location first and the repository layout second.

const path = require('path');

function toolCandidates(moduleName, from) {
  const base = from || __dirname;
  return [
    // packaged and development: umbrella-app/app/tools/entry-studio/tools/<name>.js
    path.join(base, '..', '..', 'app', 'tools', 'entry-studio', 'tools', moduleName + '.js'),
    // development layout beside umbrella-app: <repo>/animation/tools/<name>.js
    path.join(base, '..', '..', '..', 'animation', 'tools', moduleName + '.js')
  ];
}

function resolveFirstExisting(candidates, existsSync) {
  const exists = typeof existsSync === 'function' ? existsSync : require('fs').existsSync;
  for (const candidate of candidates) {
    if (exists(candidate)) return candidate;
  }
  return null;
}

function loadBundledTool(moduleName, options = {}) {
  const exists = options.existsSync;
  const resolve = options.resolve || ((candidate) => require(candidate));
  const found = resolveFirstExisting(toolCandidates(moduleName, options.from), exists);
  if (!found) return null;
  try { return resolve(found); }
  catch (error) { throw new Error(moduleName + ' could not be loaded from ' + found + ': ' + error.message); }
}

module.exports = { toolCandidates, resolveFirstExisting, loadBundledTool };
