'use strict';
// Collects the parallel-work preload bridges into one object. Each feature owns its own
// bridge module so concurrent edits never touch this file.
const parts = [
  require('./jsfb-structure-bridge'),
  require('./roster-extras-bridge'),
  require('./team-editor-bridge')
];

module.exports = function buildExtras(ipcRenderer) {
  const extras = {};
  for (const part of parts) {
    if (!part || !part.name || !part.methods) continue;
    const api = {};
    for (const [key, channel] of Object.entries(part.methods)) {
      api[key] = (payload) => ipcRenderer.invoke(channel, payload);
    }
    extras[part.name] = api;
  }
  return extras;
};
