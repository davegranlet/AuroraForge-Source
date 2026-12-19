'use strict';

// Finds tables inside a JSFB by value, offset or string, printing the table offset with
// its scalar fields so a match can be identified in context.
//
// Usage:
//   node scripts/jsfb-find.js <file.jsfb> --value 1234 [--limit 20]
//   node scripts/jsfb-find.js <file.jsfb> --offset 10496528
//   node scripts/jsfb-find.js <file.jsfb> --string someName

const fs = require('fs');
const lib = require('../animation/tools/jsfb-append-lib');

function parseArgs(argv) {
  const args = { file: argv[0], limit: 20 };
  for (let i = 1; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--value') args.value = Number(argv[++i]);
    else if (key === '--offset') args.offset = Number(argv[++i]);
    else if (key === '--string') args.string = String(argv[++i]);
    else if (key === '--limit') args.limit = Number(argv[++i]);
    else throw new Error('Unknown argument: ' + key);
  }
  if (!args.file) throw new Error('Usage: node scripts/jsfb-find.js <file.jsfb> --value N | --offset N | --string text');
  if (args.value === undefined && args.offset === undefined && args.string === undefined) {
    throw new Error('Give one of --value, --offset or --string.');
  }
  return args;
}

function readScalar(buffer, at, size) {
  if (at < 0 || at + Math.min(size, 4) > buffer.length) return null;
  if (size === 1) return buffer.readUInt8(at);
  if (size === 2) return buffer.readUInt16LE(at);
  return buffer.readUInt32LE(at);
}

// A 4-byte field whose uoffset lands inside the file is a reference; everything else is
// treated as a scalar. This mirrors how the inspector classifies fields.
function fieldKind(buffer, field) {
  if (field.size === 4 && field.at + 4 <= buffer.length) {
    const target = field.at + buffer.readUInt32LE(field.at);
    if (target > 4 && target < buffer.length) return { kind: 'ref', target };
  }
  return { kind: 'scalar', value: readScalar(buffer, field.at, field.size) };
}

function describeTable(buffer, offset) {
  const table = lib.tableAt(buffer, offset);
  if (!table) return null;
  return table.fields.map((field) => {
    const resolved = fieldKind(buffer, field);
    return resolved.kind === 'scalar'
      ? { id: field.field, at: field.at, width: field.size, value: resolved.value }
      : { id: field.field, at: field.at, width: field.size, ref: resolved.target };
  });
}

function walk(buffer, onTable) {
  const root = lib.readHeader(buffer).root;
  const seen = new Set();
  const queue = [root];
  let head = 0;
  while (head < queue.length) {
    const offset = queue[head++];
    if (!Number.isInteger(offset) || offset <= 4 || offset >= buffer.length || seen.has(offset)) continue;
    seen.add(offset);
    const table = lib.tableAt(buffer, offset);
    if (!table) continue;
    if (onTable(offset, table) === false) break;
    for (const field of table.fields) {
      const resolved = fieldKind(buffer, field);
      if (resolved.kind === 'ref') queue.push(resolved.target);
    }
  }
  return seen.size;
}

const args = parseArgs(process.argv.slice(2));
const buffer = fs.readFileSync(args.file);
const matches = [];

const tablesSeen = walk(buffer, (offset, table) => {
  if (args.offset !== undefined && offset === args.offset) {
    matches.push({ offset, reason: 'offset', fields: describeTable(buffer, offset) });
  }
  if (args.value !== undefined) {
    const fields = describeTable(buffer, offset) || [];
    if (fields.some((field) => field.value === args.value)) {
      matches.push({ offset, reason: 'value', fields });
    }
  }
  if (args.string !== undefined) {
    for (const field of table.fields) {
      const resolved = fieldKind(buffer, field);
      if (resolved.kind !== 'ref' || resolved.target + 4 > buffer.length) continue;
      const length = buffer.readUInt32LE(resolved.target);
      if (length < 1 || length > 512 || resolved.target + 4 + length > buffer.length) continue;
      const text = buffer.toString('utf8', resolved.target + 4, resolved.target + 4 + length);
      if (text.toLowerCase().includes(String(args.string).toLowerCase())) {
        matches.push({ offset, reason: 'string', text, fields: describeTable(buffer, offset) });
        break;
      }
    }
  }
  return matches.length < args.limit;
});

console.log(JSON.stringify({ file: args.file, tablesSeen, matchCount: matches.length, matches: matches.slice(0, args.limit) }, null, 2));
