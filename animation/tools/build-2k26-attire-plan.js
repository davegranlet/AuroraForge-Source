'use strict';
const { fnv1a64Utf8 } = require('./csa-2k26-id');
const costume = require('./append-2k26-costume-entry');
const mapping = require('./append-2k26-character-mapping-entry');
const profile = require('./append-2k26-profile-attire');
const { readSdbRecords } = require('./sdb-read');

function attirePaths(folderName, wrestlerId, slot) {
  if (typeof folderName !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(folderName) || folderName.endsWith(' ')) throw new Error('Use a plain character folder name without path separators');
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 65535 || !Number.isInteger(slot) || slot < 1 || slot > 25) throw new Error('Invalid wrestler ID or alternate attire slot');
  const character = `characters/${folderName.toLowerCase()}_a${slot}`;
  const attire = `${character}/${wrestlerId}_alt_attire`;
  return {
    characterFolderHash: character, attireFolderHash: attire,
    basemodelMdlHash: `${attire}/basemodel/basemodel.mcd`,
    basemodelMtlsHash: `${attire}/basemodel/basemodel.mtls`,
    attireMdlHash: `${attire}/${wrestlerId}_attire.mcd`,
    attireMtlsHash: `${attire}/${wrestlerId}_attire.mtls`,
  };
}

function firstFree(start, occupied) {
  for (let id = start; id <= 0xffffffff; id++) if (!occupied.has(id)) return id;
  throw new Error('No free unsigned 32-bit IDs remain');
}

function buildAttirePlan(inputs, options) {
  const { wrestlerId, folderName, name, mappingTemplateIndex } = options;
  if (typeof name !== 'string' || !name.trim() || name.includes('\0')) throw new Error('Enter an attire menu name without NUL characters');
  const cr = costume.readRows(inputs.costumes), mr = mapping.readRows(inputs.mapping), ps = profile.profiles(inputs.profiles);
  if (ps.filter(p => p.id === wrestlerId).length !== 1) throw new Error('Select a wrestler with one profile');
  const occupiedSlots = new Set([...cr.filter(r => r.wrestlerId === wrestlerId).map(r => r.attireNum), ...mr.filter(r => r.wrestlerId === wrestlerId).map(r => r.fields.attireNum ?? 0)]);
  const attireNum = options.attireNum ?? Array.from({ length: 25 }, (_, i) => i + 1).find(n => !occupiedSlots.has(n));
  if (attireNum === undefined) throw new Error('All 25 alternate slots are occupied');
  const paths = attirePaths(folderName, wrestlerId, attireNum);
  if (occupiedSlots.has(attireNum)) throw new Error('Selected attire slot is occupied');
  const template = mr.find(r => r.rowIndex === mappingTemplateIndex);
  if (mappingTemplateIndex !== undefined && (!template || template.wrestlerId !== wrestlerId)) throw new Error('Select a mapping template belonging to this wrestler');
  const renderer = require('./resolve-2k26-attire-render');
  let render;
  if (options.renderMode === 'default' || (!options.renderMode && options.renderHash === undefined)) render = renderer.defaultAttireRender(inputs.profiles, wrestlerId);
  else if (options.renderMode === 'custom') render = renderer.customAttireRender(folderName, wrestlerId, attireNum);
  else if (!options.renderMode) render = { mode: 'resolved', renderHash: options.renderHash };
  else throw new Error('Choose default or custom attire render');
  const { renderHash } = render;
  if (typeof renderHash !== 'string' || !/^(?:[0-9]+|0x[0-9a-f]+)$/i.test(renderHash) || BigInt(renderHash) > 0xffffffffffffffffn) throw new Error('Supply a resolved unsigned render hash');
  const used = new Set([...cr.map(r => r.linkId), ...mr.map(r => r.fields.newUnk2 ?? 0), ...ps.flatMap(p => p.attireVector.tables.map(at => profile.readAttire(inputs.profiles, at).linkId))]);
  const linkId = firstFree(attireNum - ((wrestlerId - 100) * 25) + 10401053, used);
  const sdb = readSdbRecords(inputs.sdb);
  const nameSdbId = firstFree(sdb.reduce((max, r) => Math.max(max, r.id), 0) + 1, new Set(sdb.map(r => r.id)));
  return {
    wrestlerId, attireNum, name, mappingTemplateIndex, linkId, nameSdbId,
    mappingValues: Object.fromEntries(Object.entries(paths).map(([key, value]) => [key, fnv1a64Utf8(value).toString()])),
    // AttireParameters ctor clears presence at +16/+25/+27/+29.
    // Combined Add Attire sets name/render; AddCharProfileAttire sets link.
    profileValues: { unc2: null, unc3: null, emptyField4: null, attireId: null, renderHash },
    assetPaths: paths,
    render,
  };
}

module.exports = { attirePaths, firstFree, buildAttirePlan };
