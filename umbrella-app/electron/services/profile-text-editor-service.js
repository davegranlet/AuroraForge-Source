'use strict';

const fs = require('fs');
const path = require('path');

function createProfileTextEditorService(options = {}) {
  const modulePath = path.resolve(options.modulePath || path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'aurora-formats', 'profile-text.js'));
  if (!fs.existsSync(modulePath)) throw new Error(`Profile text module was not found: ${modulePath}`);
  const profile = require(modulePath);
  const generatorPath = path.resolve(options.generatorPath || path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'generate-2k26-propsprofile.js'));
  if (!fs.existsSync(generatorPath)) throw new Error(`Prop profile generator was not found: ${generatorPath}`);
  const generator = require(generatorPath);

  function inspect(file) {
    const source = path.resolve(String(file || ''));
    const document = profile.parseFile(source);
    return {
      file: source,
      format: document.format,
      summary: profile.summary(document),
      placement: document.format === 'propsprofile' ? profile.readPlacement(document) : null,
      records: document.records.map((record) => record.blank ? { index: record.index, blank: true } : {
        index: record.index,
        recordType: record.recordType,
        fields: record.fields.slice(),
        terminated: record.terminated
      })
    };
  }

  function saveCopy(sourceFile, outputFile, editsOrOptions) {
    const source = path.resolve(String(sourceFile || ''));
    const target = path.resolve(String(outputFile || ''));
    if (source === target) throw new Error('Profile output must be a separate copy.');
    if (fs.existsSync(target)) throw new Error('Profile output already exists; choose a new file name.');
    const document = profile.parseFile(source);
    const options = Array.isArray(editsOrOptions) ? { edits: editsOrOptions } : (editsOrOptions || {});
    for (const edit of Array.isArray(options.edits) ? options.edits : []) {
      profile.setField(document, Number(edit.recordIndex), Number(edit.fieldIndex), edit.value);
    }
    const removeIndexes = Array.from(new Set((Array.isArray(options.deleteRecordIndexes) ? options.deleteRecordIndexes : []).map(Number)));
    if ((removeIndexes.length || (Array.isArray(options.appendRecords) && options.appendRecords.length)) && document.format !== 'propsprofile') {
      throw new Error('Adding and removing placement records is supported only for .propsprofile files.');
    }
    for (const index of removeIndexes) {
      if (!Number.isInteger(index) || index < 0 || index >= document.records.length || document.records[index].blank) {
        throw new Error(`Cannot delete missing prop profile record ${index}.`);
      }
    }
    removeIndexes.sort((a, b) => b - a).forEach((index) => document.records.splice(index, 1));
    for (const input of Array.isArray(options.appendRecords) ? options.appendRecords : []) {
      const fields = Array.isArray(input && input.fields) ? input.fields.map(String) : [];
      if (fields.length !== 8 || fields.some((value) => value.trim() === '' || !Number.isFinite(Number(value)))) {
        throw new Error('Each new prop placement must contain eight numeric fields: prop ID, position, rotation, and state.');
      }
      document.records.push({
        index: document.records.length,
        raw: '',
        blank: false,
        terminated: true,
        recordType: 'PROP',
        fields,
        rawFields: []
      });
    }
    const validation = profile.validate(document, { format: document.format });
    if (!validation.ok) throw new Error(validation.errors.join('; '));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    profile.encodeFile(document, target);
    return inspect(target);
  }

  function generatePropProfile(plan, outputFile, catalogFile) {
    const target = path.resolve(String(outputFile || ''));
    if (!target || path.extname(target).toLowerCase() !== '.propsprofile') throw new Error('Generated output must be a .propsprofile file.');
    if (fs.existsSync(target)) throw new Error('Profile output already exists; choose a new file name.');
    const result = generator.generate(plan, catalogFile);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, result.text, 'utf8');
    const reopened = profile.parseFile(target);
    const validation = profile.validate(reopened, { format: 'propsprofile' });
    if (!validation.ok) throw new Error(validation.errors.join('; '));
    return { output: target, rows: result.lines, resolved: result.resolved, profile: inspect(target) };
  }

  return { inspect, saveCopy, generatePropProfile };
}

module.exports = { createProfileTextEditorService };
