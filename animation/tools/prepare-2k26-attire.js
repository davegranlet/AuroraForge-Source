'use strict';

// Pure prepare phase for the coordinated Add Attire transaction. The caller
// commits these buffers together, using the app-wide shared ENG.sdb location.
const crypto = require('node:crypto');
const costume = require('./append-2k26-costume-entry');
const mapping = require('./append-2k26-character-mapping-entry');
const profile = require('./append-2k26-profile-attire');
const { readSdbRecords } = require('./sdb-read');
const { appendSdbStrings } = require('./append_2k26_sdb_string');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function prepareAttire(inputs, plan = {}) {
  for (const key of ['costumes', 'mapping', 'profiles', 'sdb']) {
    if (!Buffer.isBuffer(inputs?.[key])) throw new Error(`Missing ${key} buffer`);
  }
  const { wrestlerId, attireNum, name, mappingTemplateIndex, mappingValues, profileValues } = plan;
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 65535) throw new Error('wrestlerId must fit u16');
  if (!Number.isInteger(attireNum) || attireNum < 1 || attireNum > 25) throw new Error('attireNum must be 1 to 25');
  if (typeof name !== 'string' || !name.trim() || name.includes('\0')) throw new Error('Supply a nonempty attire menu name without NUL');
  if (!profileValues || ['nameSdbId', 'linkId'].some(k => Object.hasOwn(profileValues, k))) throw new Error('Profile fields must omit coordinated nameSdbId and linkId');
  const costumes = costume.readRows(inputs.costumes);
  const mappings = mapping.readRows(inputs.mapping);
  const allProfiles = profile.profiles(inputs.profiles);
  if (allProfiles.filter(p => p.id === wrestlerId).length !== 1) throw new Error('Selected wrestler requires one profile');
  const profileLinks = allProfiles.flatMap(p => p.attireVector.tables.map(at => profile.readAttire(inputs.profiles, at).linkId));
  const usedLinks = new Set([...costumes.map(r => r.linkId), ...mappings.map(r => r.fields.newUnk2 ?? 0), ...profileLinks]);
  const sdbBefore = readSdbRecords(inputs.sdb);
  const usedNames = new Set(sdbBefore.map(r => r.id));
  // Require explicit link allocation until the UI allocator is independently
  // reviewed against the game/version. Never silently substitute an occupied ID.
  const linkId = plan.linkId;
  if (!Number.isInteger(linkId) || linkId < 1 || linkId > 0xffffffff) throw new Error('Supply a nonzero u32 linkId');
  if (usedLinks.has(linkId)) throw new Error('Attire linkId is occupied in a linked table');
  const nameSdbId = plan.nameSdbId;
  if (!Number.isInteger(nameSdbId) || nameSdbId < 1 || nameSdbId > 0xffffffff) throw new Error('Supply a nonzero u32 nameSdbId');
  if (usedNames.has(nameSdbId)) throw new Error('Attire nameSdbId is occupied in shared ENG.sdb');
  const outputs = {
    costumes: costume.appendCostumeEntry(inputs.costumes, { wrestlerId, attireNum, linkId }),
    mapping: mapping.appendCharacterMappingAttireEntry(inputs.mapping, { wrestlerId, attireNum, linkId, templateIndex: mappingTemplateIndex, values: mappingValues }),
    profiles: profile.appendProfileAttire(inputs.profiles, { wrestlerId, values: { ...profileValues, nameSdbId, linkId } }),
    sdb: appendSdbStrings(inputs.sdb, [{ id: nameSdbId, text: name }]).buffer,
  };
  const newCostume = costume.readRows(outputs.costumes).at(-1);
  const newMapping = mapping.readRows(outputs.mapping).at(-1).fields;
  const newProfile = profile.readProfileAttires(outputs.profiles, wrestlerId).at(-1);
  const sdbAfter = readSdbRecords(outputs.sdb), afterById = new Map(sdbAfter.map(r => [r.id, r.text]));
  if (sdbAfter.length !== sdbBefore.length + 1 || sdbBefore.some(r => afterById.get(r.id) !== r.text)) throw new Error('Existing SDB names changed');
  if (newCostume.linkId !== linkId || newMapping.newUnk2 !== linkId || newProfile.linkId !== linkId || newProfile.nameSdbId !== nameSdbId || afterById.get(nameSdbId) !== name) throw new Error('Coordinated attire links failed reopen');
  return {
    outputs,
    receipt: {
      operation: 'prepare-add-attire', wrestlerId, attireNum, linkId, nameSdbId, name,
      files: Object.fromEntries(Object.keys(outputs).map(key => [key, { beforeSha256: hash(inputs[key]), afterSha256: hash(outputs[key]), beforeBytes: inputs[key].length, afterBytes: outputs[key].length }])),
      existingSdbNamesVerified: sdbBefore.length,
      committed: false,
      limits: ['prepared buffers only', 'asset references supplied by caller', 'unknown profile fields explicit', 'current-game acceptance unverified'],
    },
  };
}

module.exports = { prepareAttire };
