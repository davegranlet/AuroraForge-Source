'use strict';
const { readProfileAttires } = require('./append-2k26-profile-attire');
const { attirePaths } = require('./build-2k26-attire-plan');
const { fnv1a64Utf8 } = require('./csa-2k26-id');

function defaultAttireRender(profileBytes, wrestlerId) {
  // FB_GetProfile returns CharProfileParameters; +16 is its attire vector.
  // The combined helper reads render +40/presence +48 of its first element.
  const rows = readProfileAttires(profileBytes, wrestlerId);
  if (!rows.length) throw new Error('This wrestler has no existing attire render to reuse; choose a custom render');
  return { mode: 'default', renderHash: rows[0].renderHash, sourceAttireIndex: 0 };
}

function customAttireRender(folderName, wrestlerId, attireNum) {
  attirePaths(folderName, wrestlerId, attireNum); // validate the same naming rules
  const stem = `ui/assets/roster/typea/${folderName.toLowerCase()}_attire${attireNum}`;
  return { mode: 'custom', ddsPath: `${stem}.dds`, archivePath: `${stem}.tex`, renderHash: fnv1a64Utf8(`${stem}.tex`).toString() };
}

module.exports = { defaultAttireRender, customAttireRender };
