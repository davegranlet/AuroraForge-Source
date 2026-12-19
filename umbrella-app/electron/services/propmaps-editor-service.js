'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createPropmapsEditorService(options = {}) {
  const modulePath = path.resolve(options.modulePath || path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'aurora-formats', 'propmaps.js'));
  const matchCreatorModulePath = path.resolve(options.matchCreatorModulePath || path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'aurora-formats', 'matchcreator-weapon-wheel.js'));
  if (!fs.existsSync(modulePath)) throw new Error(`Prop-map module was not found: ${modulePath}`);
  if (!fs.existsSync(matchCreatorModulePath)) throw new Error(`Match Creator weapon-wheel module was not found: ${matchCreatorModulePath}`);
  const propmaps = require(modulePath);
  const matchCreator = require(matchCreatorModulePath);

  function normalizedValue(field) {
    if (field.schemaType === 'string') return field.value;
    if (field.schemaType === 'u64') return `0x${BigInt(field.value).toString(16).toUpperCase().padStart(16, '0')}`;
    return Number(field.value);
  }

  function inspect(file) {
    const source = path.resolve(String(file || ''));
    const parsed = propmaps.inspectFile(source);
    // The record type is fixed: 15 fields with their schema names and types. The screen needs
    // this to offer every field, including the ones a given record does not currently carry.
    return {
      file: source,
      ...parsed,
      schema: {
        names: propmaps.RECORD_FIELD_NAMES,
        types: propmaps.RECORD_FIELD_TYPES
      }
    };
  }

  function buildCopy(sourceFile, options = {}) {
    const source = path.resolve(String(sourceFile || ''));
    const document = propmaps.inspectFile(source);
    const records = document.records.map((record) => ({
      ...record,
      fields: (record.fields || []).map((field) => ({ ...field }))
    }));

    for (const edit of Array.isArray(options.edits) ? options.edits : []) {
      const record = records[Number(edit.recordIndex)];
      if (!record || record.nullRecord) throw new Error(`Prop-map record ${edit.recordIndex} does not exist.`);
      const index = Number(edit.fieldIndex);
      if (!Number.isInteger(index) || index < 0 || index >= propmaps.RECORD_FIELD_TYPES.length) {
        throw new Error(`Prop-map field ${edit.fieldIndex} is not supported.`);
      }
      const existing = record.fields.find((field) => field.index === index);
      if (existing) existing.value = edit.value;
      else record.fields.push({
        index,
        schemaName: propmaps.RECORD_FIELD_NAMES[index],
        schemaType: propmaps.RECORD_FIELD_TYPES[index],
        value: edit.value
      });
    }

    const removeIndexes = Array.from(new Set((Array.isArray(options.deleteRecordIndexes) ? options.deleteRecordIndexes : []).map(Number)));
    for (const index of removeIndexes) {
      if (!Number.isInteger(index) || index < 0 || index >= records.length || records[index].nullRecord) {
        throw new Error(`Cannot delete missing prop-map record ${index}.`);
      }
    }
    const removeSet = new Set(removeIndexes);
    const kept = records.filter((_record, index) => !removeSet.has(index));
    const appendRecords = Array.isArray(options.appendRecords) ? options.appendRecords : [];
    const existingIds = new Set(kept.filter((record) => !record.nullRecord)
      .map((record) => record.fields.find((field) => field.index === 0)?.value)
      .filter((value) => value !== undefined && value !== null)
      .map((value) => String(value)));
    for (const [appendIndex, input] of appendRecords.entries()) {
      const fields = Array.isArray(input && input.fields) ? input.fields.map((field) => ({ ...field })) : [];
      const id = fields.find((field) => field.index === 0)?.value;
      if (id === undefined || id === null || !/^\d+$/.test(String(id))) throw new Error(`New prop-map record ${appendIndex} needs an unsigned numeric prop_id.`);
      if (existingIds.has(String(id))) throw new Error(`Prop ID ${id} already exists in the output map.`);
      existingIds.add(String(id));
      kept.push({ index: kept.length, tableOffset: null, vtableOffset: null, vtableBytes: null, objectBytes: null, fields });
    }

    const outputBytes = propmaps.encode(kept);
    const reopened = propmaps.inspect(outputBytes);
    const expected = kept.map((record) => record.nullRecord ? null : record.fields
      .slice().sort((a, b) => a.index - b.index).map((field) => [field.index, normalizedValue(field)]));
    const actual = reopened.records.map((record) => record.nullRecord ? null : record.fields
      .slice().sort((a, b) => a.index - b.index).map((field) => [field.index, field.value]));
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('Prop-map output failed independent reopen comparison.');

    return { outputBytes, expectedCount: kept.length, source };
  }

  function writeNewFiles(entries) {
    const normalized = entries.map((entry) => ({ file: path.resolve(entry.file), bytes: entry.bytes }));
    if (new Set(normalized.map((entry) => entry.file.toLowerCase())).size !== normalized.length) {
      throw new Error('Output files must have different paths.');
    }
    for (const entry of normalized) {
      if (fs.existsSync(entry.file)) throw new Error(`Output already exists; choose a new file name: ${entry.file}`);
    }
    const created = [];
    let openFd = null;
    try {
      for (const entry of normalized) {
        fs.mkdirSync(path.dirname(entry.file), { recursive: true });
        openFd = fs.openSync(entry.file, 'wx');
        created.push(entry.file);
        fs.writeFileSync(openFd, entry.bytes);
        fs.fsyncSync(openFd);
        fs.closeSync(openFd);
        openFd = null;
      }
    } catch (error) {
      if (openFd !== null) {
        try { fs.closeSync(openFd); } catch (_) {}
      }
      for (const file of created.reverse()) {
        try { fs.unlinkSync(file); } catch (_) {}
      }
      throw error;
    }
  }

  function saveCopy(sourceFile, outputFile, options = {}) {
    const source = path.resolve(String(sourceFile || ''));
    const target = path.resolve(String(outputFile || ''));
    if (source === target) throw new Error('Prop-map output must be a separate copy.');
    const prepared = buildCopy(source, options);
    writeNewFiles([{ file: target, bytes: prepared.outputBytes }]);
    return inspect(target);
  }

  function propMapField(record, fieldIndex) {
    return (record.fields || []).find((field) => field.index === fieldIndex) || null;
  }

  function isNonzeroU64(value, label) {
    let parsed;
    try {
      if (typeof value === 'bigint') parsed = value;
      else if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) parsed = BigInt(value);
      else if (typeof value === 'string' && (/^\d+$/.test(value) || /^0x[0-9a-f]+$/i.test(value))) parsed = BigInt(value);
      else throw new Error('invalid');
    } catch (_) {
      throw new Error(`${label} must be an unsigned integer or hexadecimal value.`);
    }
    if (parsed < 0n || parsed > 0xFFFFFFFFFFFFFFFFn) throw new Error(`${label} is outside the unsigned 64-bit range.`);
    return parsed !== 0n;
  }

  function buildImportPlan(targetFile, importFile) {
    const targetMap = propmaps.inspectFile(targetFile);
    const importMap = propmaps.inspectFile(importFile);
    if (targetMap.identifier !== importMap.identifier) throw new Error('The prop-map inputs use different format identifiers.');

    const propId = (record) => {
      if (!record || record.nullRecord) return null;
      const field = propMapField(record, 0);
      return field && field.value !== null && field.value !== undefined ? String(field.value) : null;
    };
    const existingIds = new Set(targetMap.records.map(propId).filter((id) => id !== null));
    const appended = [];
    let duplicateCount = 0;
    const weaponWheelUpdates = [];
    for (const record of importMap.records) {
      if (record.nullRecord) continue;
      const id = propId(record);
      if (id === null || !/^\d+$/.test(id)) throw new Error(`Imported prop-map record ${record.index} has no usable prop_id; merge was not written.`);

      const marker = propMapField(record, 12); // Tribute persists input_WeaponWheelHash in render_hash2.
      if (marker && isNonzeroU64(marker.value, `Imported record ${record.index} render_hash2`)) {
        const sdb = propMapField(record, 10);
        if (!sdb || !Number.isInteger(Number(sdb.value)) || Number(sdb.value) <= 0 || Number(sdb.value) > 0xFFFFFFFF) {
          throw new Error(`Imported prop-map record ${record.index} has a weapon-wheel marker but no valid sdb_name ID.`);
        }
        weaponWheelUpdates.push({ propId: Number(id), sdbNameId: Number(sdb.value) });
      }

      if (existingIds.has(id)) { duplicateCount += 1; continue; }
      existingIds.add(id);
      appended.push({ fields: record.fields.map((field) => ({ ...field })) });
    }
    return {
      targetMap,
      importMap,
      appended,
      duplicateCount,
      importedRecordCount: importMap.records.filter((record) => !record.nullRecord).length,
      weaponWheelUpdates,
    };
  }

  function previewArenaPropsImport(targetFile, importFile) {
    const target = path.resolve(String(targetFile || ''));
    const imported = path.resolve(String(importFile || ''));
    if (target === imported) throw new Error('Choose two different prop-map inputs.');
    const plan = buildImportPlan(target, imported);
    return {
      importedRecordCount: plan.importedRecordCount,
      appendedCount: plan.appended.length,
      duplicateCount: plan.duplicateCount,
      weaponWheelUpdateCount: plan.weaponWheelUpdates.length,
    };
  }

  function importArenaProps(targetFile, importFile, outputFile, options = {}) {
    const target = path.resolve(String(targetFile || ''));
    const imported = path.resolve(String(importFile || ''));
    const output = path.resolve(String(outputFile || ''));
    if (target === imported) throw new Error('Choose two different prop-map inputs.');
    if (output === target || output === imported) throw new Error('Merged prop-map output must be a new separate copy.');
    const plan = buildImportPlan(target, imported);
    const outputs = [];
    const preparedMap = buildCopy(target, { appendRecords: plan.appended });
    outputs.push({ file: output, bytes: preparedMap.outputBytes });

    let matchCreatorOutput = null;
    let matchCreatorResult = null;
    if (plan.weaponWheelUpdates.length) {
      const matchCreatorSource = path.resolve(String(options.matchCreatorFile || ''));
      matchCreatorOutput = path.resolve(String(options.matchCreatorOutputFile || ''));
      if (!matchCreatorSource || matchCreatorSource === path.resolve('.')) throw new Error('Choose the shared MatchCreatorTables.jsfb used by this mod workspace.');
      if (path.basename(matchCreatorSource).toLowerCase() !== 'matchcreatortables.jsfb') throw new Error('The selected shared file must be named MatchCreatorTables.jsfb.');
      if (!matchCreatorOutput || matchCreatorOutput === path.resolve('.')) throw new Error('Choose a separate output copy for MatchCreatorTables.jsfb.');
      if (matchCreatorOutput === matchCreatorSource || matchCreatorOutput === target || matchCreatorOutput === imported || matchCreatorOutput === output) {
        throw new Error('MatchCreatorTables output must be a new file separate from all inputs and the prop-map output.');
      }
      if (path.basename(matchCreatorOutput).toLowerCase() !== 'matchcreatortables.jsfb') throw new Error('MatchCreatorTables output must be named MatchCreatorTables.jsfb so the game path stays correct.');
      const result = matchCreator.updateWeaponWheel(fs.readFileSync(matchCreatorSource), plan.weaponWheelUpdates);
      matchCreatorResult = { ...result };
      delete matchCreatorResult.buffer;
      outputs.push({ file: matchCreatorOutput, bytes: result.buffer });
    }

    writeNewFiles(outputs);
    const map = inspect(output);
    return {
      map,
      appendedCount: plan.appended.length,
      duplicateCount: plan.duplicateCount,
      importedRecordCount: plan.importedRecordCount,
      weaponWheel: matchCreatorOutput ? { outputFile: matchCreatorOutput, ...matchCreatorResult } : { updatedCount: 0, appendedCount: 0, updates: [] },
    };
  }

  return { inspect, saveCopy, importArenaProps, previewArenaPropsImport };
}

module.exports = { createPropmapsEditorService };
