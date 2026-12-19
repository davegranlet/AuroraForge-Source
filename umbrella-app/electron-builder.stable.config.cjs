'use strict';

// Stable-channel build. Same appId, product name and version as the current
// 3.x line, but the updater feed points at the public Stable repository and
// the installer is written to its own directory so the Development installer
// in dist/installer is never overwritten.
const base = require('./electron-builder.config.cjs');

module.exports = {
  ...base,
  directories: {
    ...base.directories,
    output: 'dist/stable-installer'
  },
  publish: {
    ...base.publish,
    repo: 'AuroraForge-Stable'
  }
};
