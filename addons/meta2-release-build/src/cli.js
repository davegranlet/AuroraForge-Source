'use strict';

// CLI for the generic JSFB capability (SPEC 5).
//
//   dump-schema-db <Meta.Properties.db> [--out <file>]
//   list-tables <Meta.Properties.db> [--group N] [--json]
//   dump-jsfb <file> [--schema <file.fbs>] [--db <Meta.Properties.db>] [--group N]
//                 [--schema-name <name>] [--validate] [--out <file>]
//   edit-jsfb <file> --schema <file.fbs> --set <path=value> [...] [--out <file>] [--write]
//
// Real-file checks are env-gated: when AURORA_ADDONS_INPUT is unset and no
// explicit --db is given, schema lookup is skipped with a clear message.

const fs = require('fs');
const path = require('path');
const schemaDb = require('./meta-schema-db');
const { parseAndResolve, loadSchema } = require('./meta-fbs-parse');
const codec = require('./meta-jsfb-codec');

function parseArgs(argv) {
  const args = { command: argv[0], positional: [], options: new Map() };
  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      const key = eq === -1 ? token.slice(2) : token.slice(2, eq);
      const value = eq === -1 ? undefined : token.slice(eq + 1);
      let stored = value;
      if (eq === -1) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) stored = true;
        else { stored = next; i += 1; }
      }
      if (args.options.has(key)) {
        const existing = args.options.get(key);
        if (Array.isArray(existing)) existing.push(stored);
        else args.options.set(key, [existing, stored]);
      } else {
        args.options.set(key, stored);
      }
    } else {
      args.positional.push(token);
    }
  }
  return args;
}

function usage() {
  return [
    'usage:',
    '  node cli.js dump-schema-db <Meta.Properties.db> [--out <file>]',
    '  node cli.js list-tables <Meta.Properties.db> [--group N] [--json]',
    '  node cli.js dump-jsfb <file> [--schema <file.fbs>] [--db <Meta.Properties.db>] [--group N]',
    '                    [--schema-name <name>] [--validate] [--out <file>]',
    '  node cli.js edit-jsfb <file> (--schema <file.fbs> | --db <Meta.Properties.db>) --set <path=value> [...] [--out <file>] [--write]',
  ].join('\n');
}

function loadDbFromOptions(options) {
  const explicit = options.get('db');
  if (explicit) return schemaDb.parseSchemaDb(schemaDb.loadSchemaDb(explicit));
  const inputRoot = process.env.AURORA_ADDONS_INPUT;
  if (!inputRoot) return null;
  const dbPath = schemaDb.findSchemaDb(inputRoot);
  if (!dbPath) return null;
  return schemaDb.parseSchemaDb(schemaDb.loadSchemaDb(dbPath));
}

function findSchemaForBuffer(buf, db, group, schemaName) {
  const ident = buf.subarray(4, 8).toString('ascii');
  let candidates = db.schemas.filter((s) => s.identifier === ident);
  if (group !== undefined) candidates = candidates.filter((s) => s.group === group);
  if (schemaName) candidates = candidates.filter((s) => s.name === schemaName);
  const tried = [];
  for (const entry of candidates) {
    try {
      const schema = parseAndResolve(entry.fbs.toString('utf8'));
      const model = codec.readJsfb(buf, schema, { validate: true });
      return { schema, entry, model };
    } catch (error) {
      tried.push({ name: entry.name, error: error.message });
    }
  }
  return { schema: null, tried, ident };
}

function resolveSchemaForBuffer(buf, options) {
  const explicitSchema = options.get('schema');
  if (explicitSchema) {
    const schema = loadSchema(explicitSchema);
    const model = codec.readJsfb(buf, schema, { validate: options.has('validate') });
    return { schema, model, entry: null };
  }
  const db = loadDbFromOptions(options);
  if (!db) {
    throw new Error('no schema given: pass --schema <file.fbs>, --db <Meta.Properties.db>, or set AURORA_ADDONS_INPUT');
  }
  const group = options.has('group') ? Number(options.get('group')) : undefined;
  const found = findSchemaForBuffer(buf, db, group, options.get('schema-name'));
  if (!found.schema) {
    const detail = found.tried && found.tried.length
      ? `\n  tried: ${found.tried.map((t) => `${t.name} (${t.error})`).join('\n  ')}`
      : '';
    throw new Error(`no schema matched ident '${found.ident}'${detail}`);
  }
  return found;
}

function parseSetValue(text) {
  const eq = text.indexOf('=');
  if (eq === -1) throw new Error(`--set expects <path>=<value>, got '${text}'`);
  const keyPath = text.slice(0, eq);
  const raw = text.slice(eq + 1);
  let value;
  try { value = JSON.parse(raw); } catch { value = raw; }
  return { keyPath, value };
}

function cmdDumpSchemaDb(args) {
  const [dbPath] = args.positional;
  if (!dbPath) throw new Error('dump-schema-db: missing <Meta.Properties.db>');
  const plain = schemaDb.loadSchemaDb(dbPath);
  const db = schemaDb.parseSchemaDb(plain);
  const json = schemaDb.schemaDbToJson(db);
  const out = JSON.stringify(json, null, 2);
  const outPath = args.options.get('out');
  if (outPath) fs.writeFileSync(outPath, out);
  else process.stdout.write(out + '\n');
  process.stderr.write(`schemas=${db.schemas.length} groups=${db.dict.size} num2=${db.num2}\n`);
  return 0;
}

function cmdListTables(args) {
  const [dbPath] = args.positional;
  if (!dbPath) throw new Error('list-tables: missing <Meta.Properties.db>');
  const db = schemaDb.parseSchemaDb(schemaDb.loadSchemaDb(dbPath));
  const group = args.options.has('group') ? Number(args.options.get('group')) : undefined;
  const rows = db.schemas.filter((s) => group === undefined || s.group === group);
  if (args.options.has('json')) {
    const out = JSON.stringify(rows.map((s) => ({
      group: s.group, identifier: s.identifier, name: s.name, description: s.description, fbsBytes: s.fbs.length,
    })), null, 2);
    process.stdout.write(out + '\n');
  } else {
    for (const s of rows) process.stdout.write(`group ${s.group}  ${s.identifier}  ${s.name}  ${s.fbs.length}B\n`);
  }
  process.stderr.write(`listed ${rows.length} schemas\n`);
  return 0;
}

function cmdDumpJsfb(args) {
  const [file] = args.positional;
  if (!file) throw new Error('dump-jsfb: missing <file>');
  const buf = fs.readFileSync(file);
  const { schema, model, entry } = resolveSchemaForBuffer(buf, args.options);
  const out = codec.modelToPrettyJson(model);
  const outPath = args.options.get('out');
  if (outPath) fs.writeFileSync(outPath, out);
  else process.stdout.write(out + '\n');
  process.stderr.write(`ident=${model.ident} schema=${entry ? entry.name : 'explicit'} root=${schema.rootType} bytes=${model.length}\n`);
  return 0;
}

function cmdEditJsfb(args) {
  const [file] = args.positional;
  if (!file) throw new Error('edit-jsfb: missing <file>');
  const setOption = args.options.get('set');
  const collected = setOption === undefined ? [] : Array.isArray(setOption) ? setOption : [setOption];
  if (collected.length === 0) throw new Error('edit-jsfb: at least one --set <path=value> is required');
  const buf = fs.readFileSync(file);
  let schema;
  let model;
  if (args.options.get('schema')) {
    schema = loadSchema(args.options.get('schema'));
    model = codec.readJsfb(buf, schema, { validate: args.options.has('validate') });
  } else {
    const found = resolveSchemaForBuffer(buf, args.options);
    schema = found.schema;
    model = found.model;
  }
  const changes = [];
  for (const item of collected) {
    const { keyPath, value } = parseSetValue(item);
    const change = codec.setPath(model, keyPath, value);
    changes.push({ path: keyPath, value, ...change });
  }
  const write = Boolean(args.options.has('write'));
  const outPath = args.options.get('out') || `${file}.edited.jsfb`;
  if (write && path.resolve(outPath) === path.resolve(file)) {
    throw new Error('edit-jsfb: refusing to overwrite the input; pass --out <file>');
  }
  process.stdout.write(`${JSON.stringify(changes, null, 2)}\n`);
  if (write) {
    const out = codec.writeJsfb(model, schema);
    fs.writeFileSync(outPath, out);
    process.stderr.write(`wrote ${outPath} (${out.length} bytes)\n`);
  } else {
    process.stderr.write(`dry run: ${changes.length} edit(s); re-run with --write to produce ${outPath}\n`);
  }
  return 0;
}

function main(argv) {
  const args = parseArgs(argv);
  try {
    switch (args.command) {
      case 'dump-schema-db': return cmdDumpSchemaDb(args);
      case 'list-tables': return cmdListTables(args);
      case 'dump-jsfb': return cmdDumpJsfb(args);
      case 'edit-jsfb': return cmdEditJsfb(args);
      default:
        process.stderr.write(usage() + '\n');
        return 2;
    }
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    return 1;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { main, parseArgs, findSchemaForBuffer, resolveSchemaForBuffer };
