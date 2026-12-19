'use strict';

// FlatBuffers .fbs schema parser (SPEC 3.3 / B2).
//
// Produces Aurora's own schema IR: namespace, root type, file identifier, and
// ordered tables / structs / enums / unions with FlatBuffers vtable slot ids.
// No FlatSharp, no generated classes, no code copied from the input.
//
// Field id rule (flatc-compatible): fields are numbered in declaration order
// starting at 0; an explicit `(id: N)` sets the next id to N+1; a deprecated
// field still consumes its id; a union field consumes two ids (type slot then
// value slot).

const fs = require('fs');

const SCALAR_TYPES = {
  bool: { size: 1, alignment: 1, signed: false },
  byte: { size: 1, alignment: 1, signed: true },
  int8: { size: 1, alignment: 1, signed: true },
  ubyte: { size: 1, alignment: 1, signed: false },
  uint8: { size: 1, alignment: 1, signed: false },
  short: { size: 2, alignment: 2, signed: true },
  int16: { size: 2, alignment: 2, signed: true },
  ushort: { size: 2, alignment: 2, signed: false },
  uint16: { size: 2, alignment: 2, signed: false },
  int: { size: 4, alignment: 4, signed: true },
  int32: { size: 4, alignment: 4, signed: true },
  uint: { size: 4, alignment: 4, signed: false },
  uint32: { size: 4, alignment: 4, signed: false },
  long: { size: 8, alignment: 8, signed: true },
  int64: { size: 8, alignment: 8, signed: true },
  ulong: { size: 8, alignment: 8, signed: false },
  uint64: { size: 8, alignment: 8, signed: false },
  float: { size: 4, alignment: 4, signed: true },
  float32: { size: 4, alignment: 4, signed: true },
  double: { size: 8, alignment: 8, signed: true },
  float64: { size: 8, alignment: 8, signed: true },
};

function tokenize(text) {
  const tokens = [];
  let i = 0;
  const isIdentStart = (c) => /[A-Za-z_]/.test(c);
  const isIdentPart = (c) => /[A-Za-z0-9_.]/.test(c);
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (isIdentStart(c)) {
      let j = i + 1;
      while (j < text.length && isIdentPart(text[j])) j += 1;
      tokens.push({ type: 'ident', value: text.slice(i, j) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '-' && /[0-9]/.test(text[i + 1] || ''))) {
      let j = i + 1;
      while (j < text.length && /[0-9a-fA-FxX.eE+]/.test(text[j])) j += 1;
      // A trailing '-' can only belong to an exponent we already accepted.
      tokens.push({ type: 'number', value: text.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let value = '';
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\' && j + 1 < text.length) { value += text[j + 1]; j += 2; } else { value += text[j]; j += 1; }
      }
      if (j >= text.length) throw new Error('fbs-parse: unterminated string literal');
      tokens.push({ type: 'string', value });
      i = j + 1;
      continue;
    }
    tokens.push({ type: 'punct', value: c });
    i += 1;
  }
  return tokens;
}

function parseFbs(text) {
  if (typeof text !== 'string') throw new TypeError('parseFbs: expected a string');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const tokens = tokenize(text);
  let p = 0;
  const peek = (n = 0) => tokens[p + n];
  const next = () => tokens[p++];
  const atEnd = () => p >= tokens.length;
  const isPunct = (t, v) => t && t.type === 'punct' && t.value === v;
  const isIdent = (t, v) => t && t.type === 'ident' && (v === undefined || t.value === v);
  const expectPunct = (v) => {
    const t = next();
    if (!isPunct(t, v)) throw new Error(`fbs-parse: expected '${v}' but saw ${t ? `'${t.value}'` : 'end of input'}`);
  };
  const expectIdent = (what) => {
    const t = next();
    if (!t || t.type !== 'ident') throw new Error(`fbs-parse: expected ${what} but saw ${t ? `'${t.value}'` : 'end of input'}`);
    return t.value;
  };
  const expectString = () => {
    const t = next();
    if (!t || t.type !== 'string') throw new Error(`fbs-parse: expected string but saw ${t ? `'${t.value}'` : 'end of input'}`);
    return t.value;
  };
  const skipStatement = () => {
    let depth = 0;
    while (!atEnd()) {
      const t = next();
      if (isPunct(t, '{')) depth += 1;
      else if (isPunct(t, '}')) { if (depth === 0) return; depth -= 1; }
      else if (isPunct(t, ';') && depth === 0) return;
    }
  };

  const ir = {
    namespace: '',
    rootType: null,
    fileIdentifier: null,
    fileExtension: null,
    attributes: [],
    tables: [],
    structs: [],
    enums: [],
    unions: [],
  };

  const parseTypeName = () => {
    if (isPunct(peek(), '[')) {
      next();
      const elem = parseTypeName();
      let length = null;
      if (isPunct(peek(), ':')) {
        next();
        const t = next();
        if (!t || t.type !== 'number') throw new Error('fbs-parse: fixed-length array needs a numeric length');
        length = Number(t.value);
        if (!Number.isInteger(length) || length < 0) throw new Error(`fbs-parse: bad array length '${t.value}'`);
      }
      expectPunct(']');
      return length === null ? { kind: 'vector', elem } : { kind: 'array', elem, length };
    }
    return { kind: 'named', name: expectIdent('type name') };
  };

  const parseAttributes = () => {
    const attrs = [];
    while (isPunct(peek(), '(')) {
      next();
      while (!isPunct(peek(), ')') && !atEnd()) {
        const name = expectIdent('attribute name');
        let arg = null;
        if (isPunct(peek(), ':')) {
          next();
          const t = next();
          if (!t) throw new Error('fbs-parse: unterminated attribute');
          arg = t.value;
        }
        attrs.push({ name, arg });
        if (isPunct(peek(), ',')) next();
      }
      expectPunct(')');
    }
    return attrs;
  };

  const parseDefault = () => {
    const t = next();
    if (!t) throw new Error('fbs-parse: missing default value');
    if (t.type === 'number') {
      const value = Number(t.value);
      if (!Number.isFinite(value)) throw new Error(`fbs-parse: bad default '${t.value}'`);
      return { kind: 'number', value };
    }
    if (t.type === 'ident') {
      if (t.value === 'true') return { kind: 'bool', value: true };
      if (t.value === 'false') return { kind: 'bool', value: false };
      return { kind: 'ident', value: t.value };
    }
    throw new Error(`fbs-parse: unexpected default '${t.value}'`);
  };

  const parseFields = () => {
    const fields = [];
    while (!isPunct(peek(), '}') && !atEnd()) {
      if (isPunct(peek(), ';')) { next(); continue; }
      const name = expectIdent('field name');
      expectPunct(':');
      const type = parseTypeName();
      let defaultValue = null;
      if (isPunct(peek(), '=')) { next(); defaultValue = parseDefault(); }
      const attributes = parseAttributes();
      if (isPunct(peek(), ';')) next();
      fields.push({ name, type, default: defaultValue, attributes });
    }
    expectPunct('}');
    return fields;
  };

  while (!atEnd()) {
    const t = peek();
    if (isPunct(t, ';')) { next(); continue; }
    if (t.type !== 'ident') throw new Error(`fbs-parse: unexpected token '${t.value}'`);
    switch (t.value) {
      case 'namespace': {
        next();
        const parts = [expectIdent('namespace')];
        while (isPunct(peek(), '.')) { next(); parts.push(expectIdent('namespace')); }
        ir.namespace = parts.join('.');
        expectPunct(';');
        break;
      }
      case 'table': {
        next();
        const name = expectIdent('table name');
        const attributes = parseAttributes();
        expectPunct('{');
        const fields = parseFields();
        ir.tables.push({ name, attributes, fields });
        break;
      }
      case 'struct': {
        next();
        const name = expectIdent('struct name');
        const attributes = parseAttributes();
        expectPunct('{');
        const fields = parseFields();
        ir.structs.push({ name, attributes, fields });
        break;
      }
      case 'enum': {
        next();
        const name = expectIdent('enum name');
        let baseType = { kind: 'named', name: 'int' };
        if (isPunct(peek(), ':')) { next(); baseType = parseTypeName(); }
        expectPunct('{');
        const values = [];
        let nextValue = 0;
        while (!isPunct(peek(), '}') && !atEnd()) {
          if (isPunct(peek(), ',')) { next(); continue; }
          const valueName = expectIdent('enum value');
          if (isPunct(peek(), '=')) {
            next();
            const d = parseDefault();
            if (d.kind !== 'number') throw new Error(`fbs-parse: enum value ${valueName} must be numeric`);
            nextValue = d.value;
          }
          values.push({ name: valueName, value: nextValue });
          nextValue += 1;
          if (isPunct(peek(), ',')) next();
        }
        expectPunct('}');
        ir.enums.push({ name, baseType, values });
        break;
      }
      case 'union': {
        next();
        const name = expectIdent('union name');
        let baseType = { kind: 'named', name: 'ubyte' };
        if (isPunct(peek(), ':')) { next(); baseType = parseTypeName(); }
        expectPunct('{');
        const values = [];
        let nextValue = 1;
        while (!isPunct(peek(), '}') && !atEnd()) {
          if (isPunct(peek(), ',')) { next(); continue; }
          const valueName = expectIdent('union member');
          if (isPunct(peek(), '=')) {
            next();
            const d = parseDefault();
            if (d.kind !== 'number') throw new Error(`fbs-parse: union member ${valueName} must be numeric`);
            nextValue = d.value;
          }
          values.push({ name: valueName, value: nextValue });
          nextValue += 1;
          if (isPunct(peek(), ',')) next();
        }
        expectPunct('}');
        ir.unions.push({ name, baseType, values });
        break;
      }
      case 'root_type': next(); ir.rootType = expectIdent('root type'); expectPunct(';'); break;
      case 'file_identifier': next(); ir.fileIdentifier = expectString(); expectPunct(';'); break;
      case 'file_extension': next(); ir.fileExtension = expectString(); expectPunct(';'); break;
      case 'attribute': next(); ir.attributes.push(expectString()); expectPunct(';'); break;
      case 'rpc_service': next(); expectIdent('rpc service name'); expectPunct('{'); skipStatement(); break;
      default:
        throw new Error(`fbs-parse: unknown top-level declaration '${t.value}'`);
    }
  }
  return ir;
}

function alignUp(value, alignment) {
  return Math.ceil(value / alignment) * alignment;
}

function scalarType(name) {
  const spec = SCALAR_TYPES[name];
  if (!spec) return null;
  return { kind: 'scalar', name, size: spec.size, alignment: spec.alignment, signed: spec.signed };
}

function resolveFbs(ir) {
  const tables = new Map();
  const structs = new Map();
  const enums = new Map();
  const unions = new Map();

  for (const t of ir.tables) {
    if (tables.has(t.name)) throw new Error(`fbs-parse: duplicate table '${t.name}'`);
    tables.set(t.name, { kind: 'table', name: t.name, attributes: t.attributes, fields: t.fields });
  }
  for (const s of ir.structs) {
    if (structs.has(s.name)) throw new Error(`fbs-parse: duplicate struct '${s.name}'`);
    structs.set(s.name, { kind: 'struct', name: s.name, attributes: s.attributes, fields: s.fields });
  }
  for (const e of ir.enums) {
    if (enums.has(e.name)) throw new Error(`fbs-parse: duplicate enum '${e.name}'`);
    enums.set(e.name, { kind: 'enum', name: e.name, baseType: e.baseType, values: e.values });
  }
  for (const u of ir.unions) {
    if (unions.has(u.name)) throw new Error(`fbs-parse: duplicate union '${u.name}'`);
    unions.set(u.name, { kind: 'union', name: u.name, baseType: u.baseType, values: u.values });
  }

  const resolveType = (type, where) => {
    if (type.kind === 'vector') return { kind: 'vector', elem: resolveType(type.elem, where) };
    if (type.kind === 'array') {
      const elem = resolveType(type.elem, where);
      if (elem.kind === 'string' || elem.kind === 'table' || elem.kind === 'union' || elem.kind === 'vector' || elem.kind === 'array') {
        throw new Error(`fbs-parse: fixed-length array of ${elem.kind} is not allowed at ${where}`);
      }
      return { kind: 'array', elem, length: type.length, size: elem.size * type.length, alignment: elem.alignment };
    }
    if (type.kind === 'scalar') return scalarType(type.name);
    const name = type.name;
    if (name === 'string') return { kind: 'string' };
    if (SCALAR_TYPES[name]) return scalarType(name);
    if (enums.has(name)) {
      const e = enums.get(name);
      const base = e.base || resolveType(e.baseType, `enum ${name}`);
      const values = e.values instanceof Map ? e.values : new Map(e.values.map((v) => [v.name, v.value]));
      return {
        kind: 'enum', name, base, size: base.size, alignment: base.alignment, signed: base.signed,
        values,
      };
    }
    if (structs.has(name)) {
      const s = structs.get(name);
      const fields = layoutStruct(s.fields, `struct ${name}`);
      const alignment = fields.reduce((m, f) => Math.max(m, f.type.alignment), 1);
      let size = 0;
      for (const f of fields) size = Math.max(size, f.offset + f.type.size);
      size = alignUp(size, alignment);
      return { kind: 'struct', name, fields, size, alignment };
    }
    if (unions.has(name)) {
      const u = unions.get(name);
      const base = u.base || resolveType(u.baseType, `union ${name}`);
      const values = u.values instanceof Map ? u.values : new Map(u.values.map((v) => [v.name, v.value]));
      return {
        kind: 'union', name, base, size: base.size, alignment: base.alignment, signed: base.signed,
        values,
      };
    }
    if (tables.has(name)) return { kind: 'table', name };
    throw new Error(`fbs-parse: unknown type '${name}' referenced by ${where}`);
  };

  const layoutStruct = (fields, where) => {
    let offset = 0;
    const laid = [];
    for (const f of fields) {
      const type = resolveType(f.type, `${where}.${f.name}`);
      if (type.kind === 'string' || type.kind === 'table' || type.kind === 'union' || type.kind === 'vector') {
        throw new Error(`fbs-parse: ${where}.${f.name} is ${type.kind}, which is not allowed in a struct`);
      }
      offset = alignUp(offset, type.alignment);
      laid.push({ name: f.name, type, offset, size: type.size, default: f.default });
      offset += type.size;
    }
    return laid;
  };

  // Resolve enums/unions/structs first so tables can reference them.
  const resolvedEnums = new Map();
  for (const [name, e] of enums) {
    const base = resolveType(e.baseType, `enum ${name}`);
    resolvedEnums.set(name, {
      kind: 'enum', name, base, size: base.size, alignment: base.alignment, signed: base.signed,
      values: new Map(e.values.map((v) => [v.name, v.value])),
    });
  }
  enums.clear();
  for (const [name, e] of resolvedEnums) enums.set(name, e);

  const resolvedUnions = new Map();
  for (const [name, u] of unions) {
    const base = resolveType(u.baseType, `union ${name}`);
    resolvedUnions.set(name, {
      kind: 'union', name, base, size: base.size, alignment: base.alignment, signed: base.signed,
      values: new Map(u.values.map((v) => [v.name, v.value])),
    });
  }
  unions.clear();
  for (const [name, u] of resolvedUnions) unions.set(name, u);

  const resolvedStructs = new Map();
  for (const [name, s] of structs) {
    const fields = layoutStruct(s.fields, `struct ${name}`);
    const alignment = fields.reduce((m, f) => Math.max(m, f.type.alignment), 1);
    let size = 0;
    for (const f of fields) size = Math.max(size, f.offset + f.type.size);
    size = alignUp(size, alignment);
    resolvedStructs.set(name, { kind: 'struct', name, attributes: s.attributes, fields, size, alignment });
  }
  structs.clear();
  for (const [name, s] of resolvedStructs) structs.set(name, s);

  const unionNames = new Set(unions.keys());
  const resolvedTables = new Map();
  for (const [name, t] of tables) {
    let nextId = 0;
    const fields = t.fields.map((f) => {
      const type = resolveType(f.type, `table ${name}.${f.name}`);
      const attrs = new Map(f.attributes.map((a) => [a.name, a.arg]));
      let id;
      if (attrs.has('id')) {
        id = Number(attrs.get('id'));
        if (!Number.isInteger(id) || id < 0) throw new Error(`fbs-parse: bad id for ${name}.${f.name}`);
        nextId = id + 1;
      } else {
        id = nextId;
        nextId += 1;
      }
      const isUnion = type.kind === 'union'
        || (type.kind === 'vector' && type.elem.kind === 'union');
      const field = {
        name: f.name, id, type, default: f.default,
        deprecated: attrs.has('deprecated'),
        attributes: f.attributes,
        union: isUnion,
        typeId: isUnion ? id : null,
        valueId: isUnion ? id + 1 : null,
      };
      if (isUnion) nextId = id + 2;
      return field;
    });
    resolvedTables.set(name, { kind: 'table', name, attributes: t.attributes, fields });
  }
  tables.clear();
  for (const [name, t] of resolvedTables) tables.set(name, t);

  if (!ir.rootType) throw new Error('fbs-parse: schema has no root_type');
  if (!tables.has(ir.rootType)) throw new Error(`fbs-parse: root_type '${ir.rootType}' is not a table`);

  return {
    namespace: ir.namespace,
    rootType: ir.rootType,
    fileIdentifier: ir.fileIdentifier,
    fileExtension: ir.fileExtension,
    attributes: ir.attributes,
    tables,
    structs,
    enums,
    unions,
  };
}

function parseAndResolve(text) {
  return resolveFbs(parseFbs(text));
}

function loadSchema(filePath) {
  return parseAndResolve(fs.readFileSync(filePath, 'utf8'));
}

module.exports = {
  SCALAR_TYPES,
  tokenize,
  parseFbs,
  resolveFbs,
  parseAndResolve,
  loadSchema,
  alignUp,
};
